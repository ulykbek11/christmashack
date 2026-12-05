-- Тайный Санта: схема, жеребьёвка и анонимность.
-- Пары лежат в public.assignments. Клиент может прочитать строку только если
-- giver_id = auth.uid(). Организатор такой политики не имеет.
-- Вставить пары может только service_role через apply_draw.

create extension if not exists pgcrypto;

create schema if not exists private;
revoke all on schema private from public;
grant usage on schema private to authenticated, service_role;

-- ---------------------------------------------------------------------------
-- Tables
-- ---------------------------------------------------------------------------

create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  display_name text not null check (char_length(trim(display_name)) between 1 and 80),
  avatar_url text,
  locale text not null default 'ru' check (locale in ('ru', 'kk', 'en')),
  is_demo boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.profile_secrets (
  user_id uuid primary key references public.profiles (id) on delete cascade,
  email text,
  phone text,
  telegram_id text unique
);

create table public.groups (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(trim(name)) between 2 and 80),
  budget_kzt integer not null check (budget_kzt >= 100 and budget_kzt <= 100000000),
  draw_at timestamptz,
  gift_date date not null,
  wishlist_deadline date,
  invite_code text not null unique default '',
  organizer_id uuid not null references public.profiles (id) on delete restrict,
  telegram_chat_id text,
  status text not null default 'gathering' check (status in ('gathering', 'drawn', 'revealed')),
  is_demo boolean not null default false,
  drawn_at timestamptz,
  revealed_at timestamptz,
  share_token text unique,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.group_members (
  group_id uuid not null references public.groups (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  is_organizer boolean not null default false,
  joined_at timestamptz not null default now(),
  primary key (group_id, user_id)
);

create table public.exclusions (
  id uuid primary key default gen_random_uuid(),
  group_id uuid not null references public.groups (id) on delete cascade,
  user_a uuid not null references public.profiles (id) on delete cascade,
  user_b uuid not null references public.profiles (id) on delete cascade,
  created_at timestamptz not null default now(),
  check (user_a <> user_b)
);

create unique index exclusions_pair_uniq
  on public.exclusions (group_id, least(user_a, user_b), greatest(user_a, user_b));

create table public.wishlist_items (
  id uuid primary key default gen_random_uuid(),
  group_id uuid not null references public.groups (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  title text not null check (char_length(trim(title)) between 1 and 160),
  comment text check (comment is null or char_length(comment) <= 500),
  url text check (url is null or char_length(url) <= 600),
  image_url text,
  price_kzt integer check (price_kzt is null or price_kzt >= 0),
  is_anti boolean not null default false,
  created_at timestamptz not null default now()
);

create table public.assignments (
  id uuid primary key default gen_random_uuid(),
  group_id uuid not null references public.groups (id) on delete cascade,
  giver_id uuid not null references public.profiles (id) on delete restrict,
  recipient_id uuid not null references public.profiles (id) on delete restrict,
  bought_at timestamptz,
  received_at timestamptz,
  thanks_text text,
  thanks_photo_path text,
  gift_photo_path text,
  created_at timestamptz not null default now(),
  check (giver_id <> recipient_id),
  unique (group_id, giver_id),
  unique (group_id, recipient_id)
);

create table public.messages (
  id uuid primary key default gen_random_uuid(),
  group_id uuid not null references public.groups (id) on delete cascade,
  assignment_id uuid not null references public.assignments (id) on delete cascade,
  body text not null check (char_length(body) between 1 and 1000),
  from_giver boolean not null,
  kind text not null default 'chat' check (kind in ('chat', 'elf', 'system')),
  created_at timestamptz not null default now()
);

create table public.elf_questions (
  id uuid primary key default gen_random_uuid(),
  group_id uuid not null references public.groups (id) on delete cascade,
  assignment_id uuid not null references public.assignments (id) on delete cascade,
  question text not null check (char_length(question) between 1 and 300),
  answer text,
  status text not null default 'pending' check (status in ('pending', 'answered')),
  telegram_message_id text,
  created_at timestamptz not null default now(),
  answered_at timestamptz
);

create table public.notification_log (
  id bigint generated always as identity primary key,
  group_id uuid not null references public.groups (id) on delete cascade,
  user_id uuid references public.profiles (id) on delete cascade,
  kind text not null,
  created_at timestamptz not null default now(),
  unique (group_id, user_id, kind)
);

create index group_members_user_idx on public.group_members (user_id);
create index groups_organizer_idx on public.groups (organizer_id);
create index groups_due_draw_idx on public.groups (draw_at) where status = 'gathering' and draw_at is not null;
create index assignments_giver_idx on public.assignments (giver_id);
create index assignments_recipient_idx on public.assignments (recipient_id);
create index assignments_group_idx on public.assignments (group_id);
create index messages_assignment_idx on public.messages (assignment_id, created_at);
create index wishlist_owner_idx on public.wishlist_items (group_id, user_id);
create index exclusions_group_idx on public.exclusions (group_id);
create index profile_secrets_email_idx on public.profile_secrets (email);
create index elf_assignment_idx on public.elf_questions (assignment_id);

comment on table public.assignments is
  'Пары жеребьёвки. SELECT только для дарителя (giver_id = auth.uid()). Получатель и организатор строк не видят.';
comment on table public.messages is
  'Анонимный чат пары. Нет столбца с id отправителя: только from_giver.';

-- ---------------------------------------------------------------------------
-- Private helpers. Boolean only — they do not return other people's ids.
-- ---------------------------------------------------------------------------

create or replace function private.is_member(p_group_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.group_members m
    where m.group_id = p_group_id
      and m.user_id = (select auth.uid())
  );
$$;

create or replace function private.is_organizer(p_group_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.groups g
    where g.id = p_group_id
      and g.organizer_id = (select auth.uid())
  );
$$;

create or replace function private.is_assignment_party(p_assignment_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.assignments a
    where a.id = p_assignment_id
      and (
        a.giver_id = (select auth.uid())
        or a.recipient_id = (select auth.uid())
      )
  );
$$;

create or replace function private.both_members(p_group_id uuid, p_a uuid, p_b uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.group_members m
    where m.group_id = p_group_id and m.user_id = p_a
  )
  and exists (
    select 1 from public.group_members m
    where m.group_id = p_group_id and m.user_id = p_b
  );
$$;

revoke all on function private.is_member(uuid) from public, anon;
revoke all on function private.is_organizer(uuid) from public, anon;
revoke all on function private.is_assignment_party(uuid) from public, anon;
revoke all on function private.both_members(uuid, uuid, uuid) from public, anon;
grant execute on function private.is_member(uuid) to authenticated, service_role;
grant execute on function private.is_organizer(uuid) to authenticated, service_role;
grant execute on function private.is_assignment_party(uuid) to authenticated, service_role;
grant execute on function private.both_members(uuid, uuid, uuid) to authenticated, service_role;

-- ---------------------------------------------------------------------------
-- Triggers
-- ---------------------------------------------------------------------------

create or replace function public.touch_updated_at()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

create or replace function public.groups_before_insert()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  alphabet constant text := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  candidate text := '';
  i int;
  attempt int := 0;
begin
  if new.invite_code is null or length(trim(new.invite_code)) < 4 then
    loop
      candidate := '';
      for i in 1..8 loop
        candidate := candidate || substr(alphabet, 1 + floor(random() * length(alphabet))::int, 1);
      end loop;
      exit when not exists (select 1 from public.groups g where g.invite_code = candidate);
      attempt := attempt + 1;
      if attempt > 8 then
        candidate := candidate || substr(replace(gen_random_uuid()::text, '-', ''), 1, 2);
        exit;
      end if;
    end loop;
    new.invite_code := candidate;
  else
    new.invite_code := upper(trim(new.invite_code));
  end if;
  if new.status is null then
    new.status := 'gathering';
  end if;
  return new;
end;
$$;

create or replace function public.add_organizer_member()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.group_members (group_id, user_id, is_organizer)
  values (new.id, new.organizer_id, true)
  on conflict (group_id, user_id) do update set is_organizer = true;
  return new;
end;
$$;

create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  display text;
  avatar text;
begin
  display := coalesce(
    nullif(trim(new.raw_user_meta_data->>'display_name'), ''),
    nullif(split_part(coalesce(new.email, ''), '@', 1), ''),
    'Участник'
  );
  avatar := new.raw_user_meta_data->>'avatar_url';
  if avatar is null or avatar not like 'https://%' then
    avatar := null;
  end if;

  insert into public.profiles (id, display_name, avatar_url, is_demo)
  values (
    new.id,
    left(display, 80),
    left(avatar, 500),
    case when new.raw_user_meta_data->>'is_demo' = 'true' then true else false end
  );

  insert into public.profile_secrets (user_id, email, phone, telegram_id)
  values (
    new.id,
    new.email,
    new.phone,
    nullif(new.raw_user_meta_data->>'telegram_id', '')
  );
  return new;
end;
$$;

create trigger profiles_touch before update on public.profiles
  for each row execute function public.touch_updated_at();
create trigger groups_touch before update on public.groups
  for each row execute function public.touch_updated_at();
create trigger groups_defaults before insert on public.groups
  for each row execute function public.groups_before_insert();
create trigger groups_add_organizer after insert on public.groups
  for each row execute function public.add_organizer_member();

-- ---------------------------------------------------------------------------
-- Group lifecycle
-- ---------------------------------------------------------------------------

create or replace function public.create_group(
  p_name text,
  p_budget_kzt integer,
  p_draw_at timestamptz,
  p_gift_date date,
  p_wishlist_deadline date
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  uid uuid := auth.uid();
  gid uuid;
begin
  if uid is null then
    raise exception 'Нужно войти';
  end if;
  if p_name is null or char_length(trim(p_name)) < 2 then
    raise exception 'Дайте группе имя';
  end if;
  if p_budget_kzt is null or p_budget_kzt < 100 then
    raise exception 'Укажите бюджет в тенге';
  end if;
  if p_draw_at is null or p_gift_date is null then
    raise exception 'Нужны дата жеребьёвки и дата вручения';
  end if;
  if (p_draw_at at time zone 'Asia/Almaty')::date > p_gift_date then
    raise exception 'Жеребьёвка не может быть позже вручения';
  end if;
  if p_wishlist_deadline is not null and p_wishlist_deadline > p_gift_date then
    raise exception 'Дедлайн вишлиста не позже даты вручения';
  end if;

  insert into public.groups (
    name, budget_kzt, draw_at, gift_date, wishlist_deadline, organizer_id, is_demo, invite_code
  )
  values (
    trim(p_name), p_budget_kzt, p_draw_at, p_gift_date, p_wishlist_deadline, uid, false, null
  )
  returning id into gid;

  return gid;
end;
$$;

create or replace function public.join_group(p_code text)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  uid uuid := auth.uid();
  gid uuid;
  st text;
begin
  if uid is null then
    raise exception 'Нужно войти';
  end if;
  if p_code is null or length(trim(p_code)) < 4 then
    raise exception 'Введите код приглашения';
  end if;

  select id, status into gid, st
  from public.groups
  where invite_code = upper(trim(p_code));

  if gid is null then
    raise exception 'Приглашение не найдено';
  end if;
  if st <> 'gathering' then
    raise exception 'Жеребьёвка уже прошла, вступить нельзя';
  end if;

  insert into public.group_members (group_id, user_id, is_organizer)
  values (gid, uid, false)
  on conflict (group_id, user_id) do nothing;

  return gid;
end;
$$;

create or replace function public.leave_group(p_group_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  uid uuid := auth.uid();
  st text;
  org uuid;
  nxt uuid;
  remaining int;
begin
  if uid is null then
    raise exception 'Нужно войти';
  end if;
  select status, organizer_id into st, org from public.groups where id = p_group_id;
  if not found then
    raise exception 'Группа не найдена';
  end if;
  if st <> 'gathering' then
    raise exception 'После жеребьёвки выйти нельзя — пары уже назначены';
  end if;
  if not exists (
    select 1 from public.group_members where group_id = p_group_id and user_id = uid
  ) then
    return;
  end if;

  select count(*) into remaining
  from public.group_members
  where group_id = p_group_id and user_id <> uid;

  if remaining = 0 then
    delete from public.groups where id = p_group_id;
    return;
  end if;

  if org = uid then
    select user_id into nxt
    from public.group_members
    where group_id = p_group_id and user_id <> uid
    order by joined_at
    limit 1;
    update public.groups set organizer_id = nxt where id = p_group_id;
    update public.group_members set is_organizer = true
      where group_id = p_group_id and user_id = nxt;
    update public.group_members set is_organizer = false
      where group_id = p_group_id and user_id = uid;
  end if;

  delete from public.exclusions
    where group_id = p_group_id and (user_a = uid or user_b = uid);
  delete from public.wishlist_items
    where group_id = p_group_id and user_id = uid;
  delete from public.group_members
    where group_id = p_group_id and user_id = uid;
end;
$$;

create or replace function public.remove_member(p_group_id uuid, p_user_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  st text;
begin
  if auth.uid() is null then
    raise exception 'Нужно войти';
  end if;
  if not private.is_organizer(p_group_id) then
    raise exception 'Это может сделать только организатор';
  end if;
  if p_user_id = auth.uid() then
    raise exception 'Себя удалять не нужно — просто выйдите из группы';
  end if;
  select status into st from public.groups where id = p_group_id;
  if st <> 'gathering' then
    raise exception 'После жеребьёвки состав уже не меняется';
  end if;
  if not exists (
    select 1 from public.group_members where group_id = p_group_id and user_id = p_user_id
  ) then
    return;
  end if;

  delete from public.exclusions
    where group_id = p_group_id and (user_a = p_user_id or user_b = p_user_id);
  delete from public.wishlist_items
    where group_id = p_group_id and user_id = p_user_id;
  delete from public.group_members
    where group_id = p_group_id and user_id = p_user_id;
end;
$$;

-- ---------------------------------------------------------------------------
-- Reads that must not leak pairs
-- ---------------------------------------------------------------------------

create or replace function public.member_roster(p_group_id uuid)
returns table (
  user_id uuid,
  display_name text,
  avatar_url text,
  is_organizer boolean,
  is_demo boolean,
  wishes integer,
  antis integer
)
language plpgsql
stable
security definer
set search_path = public
as $$
begin
  if auth.uid() is null or not private.is_member(p_group_id) then
    raise exception 'Нет доступа';
  end if;

  return query
  select
    m.user_id,
    p.display_name,
    p.avatar_url,
    m.is_organizer,
    p.is_demo,
    (
      select count(*)::int from public.wishlist_items w
      where w.group_id = p_group_id and w.user_id = m.user_id and not w.is_anti
    ),
    (
      select count(*)::int from public.wishlist_items w
      where w.group_id = p_group_id and w.user_id = m.user_id and w.is_anti
    )
  from public.group_members m
  join public.profiles p on p.id = m.user_id
  where m.group_id = p_group_id
  order by m.is_organizer desc, m.joined_at;
end;
$$;

create or replace function public.group_progress(p_group_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  st text;
begin
  if auth.uid() is null or not private.is_member(p_group_id) then
    raise exception 'Нет доступа';
  end if;
  select status into st from public.groups where id = p_group_id;
  return jsonb_build_object(
    'members', (select count(*)::int from public.group_members where group_id = p_group_id),
    'with_wishlist', (
      select count(distinct user_id)::int from public.wishlist_items
      where group_id = p_group_id and not is_anti
    ),
    'bought', (
      select count(*)::int from public.assignments
      where group_id = p_group_id and bought_at is not null
    ),
    'received', (
      select count(*)::int from public.assignments
      where group_id = p_group_id and received_at is not null
    ),
    'status', st
  );
end;
$$;

create or replace function public.my_recipient(p_group_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  uid uuid := auth.uid();
  a public.assignments%rowtype;
  pname text;
  pavatar text;
begin
  if uid is null or not private.is_member(p_group_id) then
    raise exception 'Нет доступа';
  end if;

  select * into a
  from public.assignments
  where group_id = p_group_id and giver_id = uid;

  if not found then
    return null;
  end if;

  select display_name, avatar_url into pname, pavatar
  from public.profiles where id = a.recipient_id;

  return jsonb_build_object(
    'assignment_id', a.id,
    'bought', a.bought_at is not null,
    'received', a.received_at is not null,
    'recipient', jsonb_build_object(
      'id', a.recipient_id,
      'display_name', coalesce(pname, 'Участник'),
      'avatar_url', pavatar
    ),
    'excluded_names', coalesce((
      select jsonb_agg(case when e.user_a = uid then pb.display_name else pa.display_name end)
      from public.exclusions e
      join public.profiles pa on pa.id = e.user_a
      join public.profiles pb on pb.id = e.user_b
      where e.group_id = p_group_id and (e.user_a = uid or e.user_b = uid)
    ), '[]'::jsonb),
    'exclusion_respected', not exists (
      select 1 from public.exclusions e
      where e.group_id = p_group_id
        and (
          (e.user_a = uid and e.user_b = a.recipient_id)
          or (e.user_b = uid and e.user_a = a.recipient_id)
        )
    )
  );
end;
$$;

create or replace function public.my_santa_thread(p_group_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  uid uuid := auth.uid();
  aid uuid;
  bought boolean;
  received boolean;
begin
  if uid is null or not private.is_member(p_group_id) then
    raise exception 'Нет доступа';
  end if;

  select id, bought_at is not null, received_at is not null
    into aid, bought, received
  from public.assignments
  where group_id = p_group_id and recipient_id = uid;

  if aid is null then
    return null;
  end if;

  return jsonb_build_object(
    'assignment_id', aid,
    'bought', bought,
    'received', received
  );
end;
$$;

create or replace function public.chat_context(p_assignment_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  uid uuid := auth.uid();
  a public.assignments%rowtype;
  gname text;
  rname text;
begin
  if uid is null then
    raise exception 'Нужно войти';
  end if;

  select * into a from public.assignments where id = p_assignment_id;
  if not found then
    raise exception 'Чат не найден';
  end if;
  select name into gname from public.groups where id = a.group_id;

  if uid = a.giver_id then
    select display_name into rname from public.profiles where id = a.recipient_id;
    return jsonb_build_object(
      'assignment_id', a.id,
      'group_id', a.group_id,
      'group_name', gname,
      'role', 'giver',
      'title', coalesce(rname, 'Получатель'),
      'subtitle', 'Собеседник не знает, что пишете вы',
      'bought', a.bought_at is not null,
      'received', a.received_at is not null
    );
  elsif uid = a.recipient_id then
    return jsonb_build_object(
      'assignment_id', a.id,
      'group_id', a.group_id,
      'group_name', gname,
      'role', 'recipient',
      'title', 'Тайный Санта',
      'subtitle', 'Имя дарителя скрыто — даже от организатора',
      'bought', a.bought_at is not null,
      'received', a.received_at is not null
    );
  end if;

  raise exception 'Нет доступа к этому чату';
end;
$$;

create or replace function public.exclusion_report(p_group_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  st text;
begin
  if coalesce(auth.role(), '') <> 'service_role'
     and (auth.uid() is null or not private.is_member(p_group_id)) then
    raise exception 'Нет доступа';
  end if;

  select status into st from public.groups where id = p_group_id;

  return coalesce((
    select jsonb_agg(jsonb_build_object(
      'a', pa.display_name,
      'b', pb.display_name,
      'respected', case
        when st = 'gathering' then null
        else not exists (
          select 1 from public.assignments s
          where s.group_id = p_group_id
            and (
              (s.giver_id = e.user_a and s.recipient_id = e.user_b)
              or (s.giver_id = e.user_b and s.recipient_id = e.user_a)
            )
        )
      end
    ) order by pa.display_name)
    from public.exclusions e
    join public.profiles pa on pa.id = e.user_a
    join public.profiles pb on pb.id = e.user_b
    where e.group_id = p_group_id
  ), '[]'::jsonb);
end;
$$;

create or replace function public.reveal_pairs(p_group_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  st text;
begin
  if auth.uid() is null or not private.is_member(p_group_id) then
    raise exception 'Нет доступа';
  end if;
  select status into st from public.groups where id = p_group_id;
  if st <> 'revealed' then
    raise exception 'Пары ещё скрыты';
  end if;

  return coalesce((
    select jsonb_agg(jsonb_build_object(
      'giver', pg.display_name,
      'recipient', pr.display_name
    ) order by pg.display_name)
    from public.assignments a
    join public.profiles pg on pg.id = a.giver_id
    join public.profiles pr on pr.id = a.recipient_id
    where a.group_id = p_group_id
  ), '[]'::jsonb);
end;
$$;

-- ---------------------------------------------------------------------------
-- Writes
-- ---------------------------------------------------------------------------

create or replace function public.send_message(p_assignment_id uuid, p_body text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  uid uuid := auth.uid();
  a public.assignments%rowtype;
  clean text := trim(coalesce(p_body, ''));
  mid uuid;
  created timestamptz;
  from_giver boolean;
begin
  if uid is null then
    raise exception 'Нужно войти';
  end if;
  if char_length(clean) < 1 or char_length(clean) > 1000 then
    raise exception 'Сообщение должно быть от 1 до 1000 символов';
  end if;

  select * into a from public.assignments where id = p_assignment_id;
  if not found then
    raise exception 'Чат не найден';
  end if;
  if uid <> a.giver_id and uid <> a.recipient_id then
    raise exception 'Нет доступа к этому чату';
  end if;

  from_giver := uid = a.giver_id;
  insert into public.messages (group_id, assignment_id, body, from_giver, kind)
  values (a.group_id, a.id, clean, from_giver, 'chat')
  returning id, created_at into mid, created;

  return jsonb_build_object(
    'id', mid,
    'body', clean,
    'created_at', created,
    'from_giver', from_giver,
    'kind', 'chat',
    'mine', true
  );
end;
$$;

create or replace function public.set_bought(p_assignment_id uuid, p_value boolean)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  uid uuid := auth.uid();
begin
  if uid is null then
    raise exception 'Нужно войти';
  end if;
  update public.assignments
    set bought_at = case when p_value then coalesce(bought_at, now()) else null end
    where id = p_assignment_id and giver_id = uid;
  if not found then
    raise exception 'Отметить покупку может только даритель';
  end if;
end;
$$;

create or replace function public.set_received(p_assignment_id uuid, p_value boolean)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  uid uuid := auth.uid();
begin
  if uid is null then
    raise exception 'Нужно войти';
  end if;
  update public.assignments
    set received_at = case when p_value then coalesce(received_at, now()) else null end
    where id = p_assignment_id and recipient_id = uid;
  if not found then
    raise exception 'Отметить получение может только получатель';
  end if;
end;
$$;

create or replace function public.start_reveal(p_group_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  g public.groups%rowtype;
begin
  if auth.uid() is null or not private.is_organizer(p_group_id) then
    raise exception 'Раскрытие запускает организатор';
  end if;
  select * into g from public.groups where id = p_group_id;
  if g.status = 'gathering' then
    raise exception 'Сначала проведите жеребьёвку';
  end if;
  if g.gift_date > (timezone('Asia/Almaty', now()))::date and not g.is_demo then
    raise exception 'Раскрытие откроется в день вручения';
  end if;
  update public.groups
    set status = 'revealed', revealed_at = coalesce(revealed_at, now())
    where id = p_group_id;
end;
$$;

create or replace function public.wipe_my_data()
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  uid uuid := auth.uid();
  g record;
  nxt uuid;
  can_delete boolean;
begin
  if uid is null then
    raise exception 'Нужно войти';
  end if;

  for g in select id from public.groups where organizer_id = uid loop
    select user_id into nxt
    from public.group_members
    where group_id = g.id and user_id <> uid
    order by joined_at
    limit 1;
    if nxt is null then
      delete from public.groups where id = g.id;
    else
      update public.groups set organizer_id = nxt where id = g.id;
      update public.group_members set is_organizer = true
        where group_id = g.id and user_id = nxt;
      update public.group_members set is_organizer = false
        where group_id = g.id and user_id = uid;
    end if;
  end loop;

  delete from public.wishlist_items where user_id = uid;
  update public.messages
    set body = 'Сообщение удалено'
    where assignment_id in (
      select id from public.assignments where giver_id = uid or recipient_id = uid
    );
  delete from public.elf_questions
    where assignment_id in (
      select id from public.assignments where giver_id = uid or recipient_id = uid
    );
  update public.assignments
    set thanks_text = null, thanks_photo_path = null
    where recipient_id = uid;
  update public.assignments
    set gift_photo_path = null
    where giver_id = uid;
  delete from public.exclusions where user_a = uid or user_b = uid;
  delete from public.profile_secrets where user_id = uid;
  delete from public.notification_log where user_id = uid;

  can_delete := not exists (
    select 1 from public.assignments where giver_id = uid or recipient_id = uid
  );

  if can_delete then
    delete from public.group_members where user_id = uid;
    return true;
  end if;

  update public.profiles
    set display_name = 'Удалённый участник', avatar_url = null
    where id = uid;
  return false;
end;
$$;

-- Server-only. SECURITY INVOKER so current_user stays service_role.
create or replace function public.apply_draw(p_group_id uuid, p_pairs jsonb)
returns void
language plpgsql
security invoker
set search_path = public
as $$
declare
  st text;
  member_count int;
  pair jsonb;
  g uuid;
  r uuid;
  givers uuid[] := '{}';
  recips uuid[] := '{}';
begin
  if current_user <> 'service_role' and coalesce(auth.role(), '') <> 'service_role' then
    raise exception 'forbidden';
  end if;

  select status into st from public.groups where id = p_group_id for update;
  if not found then
    raise exception 'group_not_found';
  end if;
  if st <> 'gathering' then
    raise exception 'already_drawn';
  end if;

  select count(*) into member_count from public.group_members where group_id = p_group_id;
  if p_pairs is null or jsonb_typeof(p_pairs) <> 'array' or jsonb_array_length(p_pairs) <> member_count then
    raise exception 'pair_count';
  end if;
  if member_count < 2 then
    raise exception 'too_few';
  end if;

  for pair in select value from jsonb_array_elements(p_pairs) loop
    g := (pair->>'giver')::uuid;
    r := (pair->>'recipient')::uuid;
    if g = r then
      raise exception 'self_pair';
    end if;
    if not exists (
      select 1 from public.group_members m where m.group_id = p_group_id and m.user_id = g
    ) or not exists (
      select 1 from public.group_members m where m.group_id = p_group_id and m.user_id = r
    ) then
      raise exception 'not_member';
    end if;
    if exists (
      select 1 from public.exclusions e
      where e.group_id = p_group_id
        and least(e.user_a, e.user_b) = least(g, r)
        and greatest(e.user_a, e.user_b) = greatest(g, r)
    ) then
      raise exception 'exclusion_hit';
    end if;
    if g = any (givers) or r = any (recips) then
      raise exception 'duplicate_pair';
    end if;
    givers := givers || g;
    recips := recips || r;
    insert into public.assignments (group_id, giver_id, recipient_id)
    values (p_group_id, g, r);
  end loop;

  if cardinality(givers) <> member_count then
    raise exception 'incomplete';
  end if;

  update public.groups
    set status = 'drawn', drawn_at = now()
    where id = p_group_id;
end;
$$;

-- ---------------------------------------------------------------------------
-- RLS
-- ---------------------------------------------------------------------------

alter table public.profiles enable row level security;
alter table public.profile_secrets enable row level security;
alter table public.groups enable row level security;
alter table public.group_members enable row level security;
alter table public.exclusions enable row level security;
alter table public.wishlist_items enable row level security;
alter table public.assignments enable row level security;
alter table public.messages enable row level security;
alter table public.elf_questions enable row level security;
alter table public.notification_log enable row level security;

alter table public.profiles force row level security;
alter table public.profile_secrets force row level security;
alter table public.groups force row level security;
alter table public.group_members force row level security;
alter table public.exclusions force row level security;
alter table public.wishlist_items force row level security;
alter table public.assignments force row level security;
alter table public.messages force row level security;
alter table public.elf_questions force row level security;
alter table public.notification_log force row level security;

create policy profiles_select on public.profiles
  for select to authenticated
  using (
    id = (select auth.uid())
    or exists (
      select 1
      from public.group_members me
      join public.group_members them on them.group_id = me.group_id
      where me.user_id = (select auth.uid())
        and them.user_id = profiles.id
    )
  );

create policy profiles_update on public.profiles
  for update to authenticated
  using (id = (select auth.uid()))
  with check (id = (select auth.uid()));

create policy secrets_select on public.profile_secrets
  for select to authenticated
  using (user_id = (select auth.uid()));

create policy groups_select on public.groups
  for select to authenticated
  using ((select private.is_member(id)));

create policy groups_update on public.groups
  for update to authenticated
  using (organizer_id = (select auth.uid()))
  with check (organizer_id = (select auth.uid()));

create policy groups_delete on public.groups
  for delete to authenticated
  using (organizer_id = (select auth.uid()));

create policy members_select on public.group_members
  for select to authenticated
  using ((select private.is_member(group_id)));

create policy exclusions_select on public.exclusions
  for select to authenticated
  using ((select private.is_member(group_id)));

create policy exclusions_insert on public.exclusions
  for insert to authenticated
  with check (
    (select private.is_organizer(group_id))
    and user_a <> user_b
    and (select private.both_members(group_id, user_a, user_b))
    and exists (
      select 1 from public.groups g
      where g.id = group_id and g.status = 'gathering' and g.organizer_id = (select auth.uid())
    )
  );

create policy exclusions_delete on public.exclusions
  for delete to authenticated
  using (
    (select private.is_organizer(group_id))
    and exists (
      select 1 from public.groups g
      where g.id = exclusions.group_id and g.status = 'gathering'
    )
  );

create policy wishlist_select on public.wishlist_items
  for select to authenticated
  using (
    user_id = (select auth.uid())
    or exists (
      select 1 from public.assignments a
      where a.group_id = wishlist_items.group_id
        and a.giver_id = (select auth.uid())
        and a.recipient_id = wishlist_items.user_id
    )
  );

create policy wishlist_insert on public.wishlist_items
  for insert to authenticated
  with check (
    user_id = (select auth.uid())
    and (select private.is_member(group_id))
  );

create policy wishlist_update on public.wishlist_items
  for update to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

create policy wishlist_delete on public.wishlist_items
  for delete to authenticated
  using (user_id = (select auth.uid()));

create policy assignments_giver_select on public.assignments
  for select to authenticated
  using (giver_id = (select auth.uid()));

create policy messages_select on public.messages
  for select to authenticated
  using ((select private.is_assignment_party(assignment_id)));

create policy elf_select on public.elf_questions
  for select to authenticated
  using ((select private.is_assignment_party(assignment_id)));

-- notification_log: no policies. service_role bypasses RLS, everyone else sees nothing.

-- ---------------------------------------------------------------------------
-- Grants. service_role keeps the default full grant from Supabase.
-- ---------------------------------------------------------------------------

revoke all on public.profiles from anon, authenticated;
revoke all on public.profile_secrets from anon, authenticated;
revoke all on public.groups from anon, authenticated;
revoke all on public.group_members from anon, authenticated;
revoke all on public.exclusions from anon, authenticated;
revoke all on public.wishlist_items from anon, authenticated;
revoke all on public.assignments from anon, authenticated;
revoke all on public.messages from anon, authenticated;
revoke all on public.elf_questions from anon, authenticated;
revoke all on public.notification_log from anon, authenticated;

grant select on public.profiles to authenticated;
grant update (display_name, avatar_url, locale) on public.profiles to authenticated;

grant select on public.profile_secrets to authenticated;

grant select, delete on public.groups to authenticated;
grant update (name, budget_kzt, draw_at, gift_date, wishlist_deadline) on public.groups to authenticated;

grant select on public.group_members to authenticated;

grant select, delete on public.exclusions to authenticated;
grant insert (group_id, user_a, user_b) on public.exclusions to authenticated;

grant select, delete on public.wishlist_items to authenticated;
grant insert (group_id, user_id, title, comment, url, image_url, price_kzt, is_anti)
  on public.wishlist_items to authenticated;
grant update (title, comment, url, image_url, price_kzt, is_anti)
  on public.wishlist_items to authenticated;

grant select on public.assignments to authenticated;
grant select on public.messages to authenticated;
grant select on public.elf_questions to authenticated;

revoke all on function public.create_group(text, integer, timestamptz, date, date) from public, anon;
revoke all on function public.join_group(text) from public, anon;
revoke all on function public.leave_group(uuid) from public, anon;
revoke all on function public.remove_member(uuid, uuid) from public, anon;
revoke all on function public.member_roster(uuid) from public, anon;
revoke all on function public.group_progress(uuid) from public, anon;
revoke all on function public.my_recipient(uuid) from public, anon;
revoke all on function public.my_santa_thread(uuid) from public, anon;
revoke all on function public.chat_context(uuid) from public, anon;
revoke all on function public.exclusion_report(uuid) from public, anon;
revoke all on function public.reveal_pairs(uuid) from public, anon;
revoke all on function public.send_message(uuid, text) from public, anon;
revoke all on function public.set_bought(uuid, boolean) from public, anon;
revoke all on function public.set_received(uuid, boolean) from public, anon;
revoke all on function public.start_reveal(uuid) from public, anon;
revoke all on function public.wipe_my_data() from public, anon;
revoke all on function public.apply_draw(uuid, jsonb) from public, anon, authenticated;
revoke all on function public.touch_updated_at() from public, anon, authenticated;
revoke all on function public.groups_before_insert() from public, anon, authenticated;
revoke all on function public.add_organizer_member() from public, anon, authenticated;
revoke all on function public.handle_new_user() from public, anon, authenticated;

grant execute on function public.create_group(text, integer, timestamptz, date, date) to authenticated;
grant execute on function public.join_group(text) to authenticated;
grant execute on function public.leave_group(uuid) to authenticated;
grant execute on function public.remove_member(uuid, uuid) to authenticated;
grant execute on function public.member_roster(uuid) to authenticated;
grant execute on function public.group_progress(uuid) to authenticated;
grant execute on function public.my_recipient(uuid) to authenticated;
grant execute on function public.my_santa_thread(uuid) to authenticated;
grant execute on function public.chat_context(uuid) to authenticated;
grant execute on function public.exclusion_report(uuid) to authenticated;
grant execute on function public.reveal_pairs(uuid) to authenticated;
grant execute on function public.send_message(uuid, text) to authenticated;
grant execute on function public.set_bought(uuid, boolean) to authenticated;
grant execute on function public.set_received(uuid, boolean) to authenticated;
grant execute on function public.start_reveal(uuid) to authenticated;
grant execute on function public.wipe_my_data() to authenticated;
grant execute on function public.apply_draw(uuid, jsonb) to service_role;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

do $$
begin
  alter publication supabase_realtime add table public.messages;
exception
  when duplicate_object then null;
  when undefined_object then null;
end $$;
