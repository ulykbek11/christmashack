-- Audit fixes:
-- 1. Organizer-only group_progress, exclusions_select, exclusion_report.
-- 2. Revoke UPDATE on groups(gift_date, draw_at) from authenticated; add set_draw_schedule RPC for gathering stage.
-- 3. Explicit early_reveal flag on groups + updated start_reveal & build_story.
-- 4. Server-side group archive column (group_members.archived_at) + set_group_archived RPC.
-- 5. Deduplicate active groups per telegram_chat_id via partial unique index.
-- 6. Dedicated group_fairness table (fair_seed in own column) + eager fair_commit on group creation.
-- 7. Private gift-photos bucket + Storage cleanup in wipe_my_data().
-- 8. Collision-free group-ordinal fallback display names in SQL functions.
-- 9. Respect locale in handle_new_user() + optional pg_cron setup block.

-- ---------------------------------------------------------------------------
-- Columns & indexes
-- ---------------------------------------------------------------------------

alter table public.group_members
  add column if not exists archived_at timestamptz;

alter table public.groups
  add column if not exists early_reveal boolean not null default false,
  add column if not exists fair_commit text;

-- Deduplicate any existing active gathering groups sharing the same telegram_chat_id before creating unique index.
with ranked as (
  select
    id,
    row_number() over (partition by telegram_chat_id order by created_at asc, id asc) as rn
  from public.groups
  where telegram_chat_id is not null and status = 'gathering'
)
update public.groups g
set telegram_chat_id = null
from ranked r
where g.id = r.id and r.rn > 1;

create unique index if not exists groups_active_chat_uniq
  on public.groups (telegram_chat_id)
  where telegram_chat_id is not null and status = 'gathering';

-- ---------------------------------------------------------------------------
-- Dedicated provably-fair storage (separate column, zero client access)
-- ---------------------------------------------------------------------------

create table if not exists public.group_fairness (
  group_id uuid primary key references public.groups (id) on delete cascade,
  fair_seed text not null,
  fair_commit text not null,
  created_at timestamptz not null default now(),
  revealed_at timestamptz
);

alter table public.group_fairness enable row level security;
alter table public.group_fairness force row level security;
revoke all on public.group_fairness from public, anon, authenticated;

create or replace function public.groups_init_fairness()
returns trigger
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_seed text;
  v_commit text;
begin
  v_seed := encode(gen_random_bytes(16), 'hex');
  v_commit := encode(digest(v_seed, 'sha256'), 'hex');

  insert into public.group_fairness (group_id, fair_seed, fair_commit)
  values (new.id, v_seed, v_commit)
  on conflict (group_id) do nothing;

  update public.groups
  set fair_commit = coalesce(fair_commit, v_commit)
  where id = new.id;

  return new;
end;
$$;

drop trigger if exists groups_init_fairness_after on public.groups;
create trigger groups_init_fairness_after
  after insert on public.groups
  for each row execute function public.groups_init_fairness();

revoke all on function public.groups_init_fairness() from public, anon, authenticated;

-- Migrate any legacy fair_commit/fair_seed rows out of notification_log and backfill missing groups.
do $$
declare
  g record;
  v_seed text;
  v_commit text;
begin
  for g in select id from public.groups loop
    select substr(kind, length('fair_seed:') + 1)
      into v_seed
    from public.notification_log
    where group_id = g.id and user_id is null and kind like 'fair_seed:%'
    order by id asc
    limit 1;

    select substr(kind, length('fair_commit:') + 1)
      into v_commit
    from public.notification_log
    where group_id = g.id and user_id is null and kind like 'fair_commit:%'
    order by id asc
    limit 1;

    if v_seed is null or v_commit is null then
      v_seed := encode(gen_random_bytes(16), 'hex');
      v_commit := encode(digest(v_seed, 'sha256'), 'hex');
    end if;

    insert into public.group_fairness (group_id, fair_seed, fair_commit)
    values (g.id, v_seed, v_commit)
    on conflict (group_id) do nothing;

    update public.groups
    set fair_commit = coalesce(fair_commit, v_commit)
    where id = g.id;
  end loop;

  delete from public.notification_log
  where user_id is null and (kind like 'fair_commit:%' or kind like 'fair_seed:%');
end $$;

-- ---------------------------------------------------------------------------
-- RLS & column grant tightening
-- ---------------------------------------------------------------------------

drop policy if exists exclusions_select on public.exclusions;
create policy exclusions_select on public.exclusions
  for select to authenticated
  using ((select private.is_organizer(group_id)));

revoke update on public.groups from authenticated;
grant update (name, budget_kzt, wishlist_deadline) on public.groups to authenticated;

-- ---------------------------------------------------------------------------
-- Private storage bucket & cleanup support
-- ---------------------------------------------------------------------------

do $$
begin
  insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
  values (
    'gift-photos',
    'gift-photos',
    false,
    2621440,
    array['image/jpeg', 'image/png', 'image/webp']
  )
  on conflict (id) do update
    set public = false,
        file_size_limit = 2621440,
        allowed_mime_types = array['image/jpeg', 'image/png', 'image/webp'];
exception
  when undefined_table or insufficient_privilege then null;
end $$;

-- ---------------------------------------------------------------------------
-- Collision-free group-ordinal fallback display names
-- ---------------------------------------------------------------------------

create or replace function private.is_meaningful_name(p_name text)
returns boolean
language sql
immutable
as $$
  select length(regexp_replace(coalesce(trim(p_name), ''), '[[:punct:][:space:]]+', '', 'g')) > 0;
$$;

create or replace function private.group_member_name(p_group_id uuid, p_user_id uuid)
returns text
language sql
stable
security definer
set search_path = ''
as $$
  with ordered as (
    select
      m.user_id,
      p.display_name,
      row_number() over (order by m.joined_at asc, m.user_id asc) as seq
    from public.group_members m
    join public.profiles p on p.id = m.user_id
    where m.group_id = p_group_id
  )
  select coalesce(
    (
      select case
        when private.is_meaningful_name(o.display_name) then trim(o.display_name)
        else 'Участник ' || o.seq::text
      end
      from ordered o
      where o.user_id = p_user_id
    ),
    'Участник'
  );
$$;

revoke all on function private.is_meaningful_name(text) from public, anon;
revoke all on function private.group_member_name(uuid, uuid) from public, anon;
grant execute on function private.is_meaningful_name(text) to authenticated, service_role;
grant execute on function private.group_member_name(uuid, uuid) to authenticated, service_role;

-- ---------------------------------------------------------------------------
-- Updated user creation (respect Telegram / metadata locale)
-- ---------------------------------------------------------------------------

create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  display text;
  avatar text;
  loc text;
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
  loc := lower(coalesce(new.raw_user_meta_data->>'locale', 'ru'));
  if loc not in ('ru', 'kk', 'en') then
    loc := 'ru';
  end if;

  insert into public.profiles (id, display_name, avatar_url, locale, is_demo)
  values (
    new.id,
    left(display, 80),
    left(avatar, 500),
    loc,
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

-- ---------------------------------------------------------------------------
-- Updated RPCs
-- ---------------------------------------------------------------------------

create or replace function public.set_group_archived(p_group_id uuid, p_archived boolean)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  uid uuid := auth.uid();
begin
  if uid is null or not private.is_member(p_group_id) then
    raise exception 'Нет доступа';
  end if;
  update public.group_members
  set archived_at = case when coalesce(p_archived, false) then now() else null end
  where group_id = p_group_id and user_id = uid;
end;
$$;

create or replace function public.set_draw_schedule(p_group_id uuid, p_draw_at timestamptz)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  g public.groups%rowtype;
begin
  if auth.uid() is null or not private.is_organizer(p_group_id) then
    raise exception 'Менять дату может только организатор';
  end if;
  select * into g from public.groups where id = p_group_id;
  if not found then
    raise exception 'Группа не найдена';
  end if;
  if g.status <> 'gathering' then
    raise exception 'После жеребьёвки расписание менять нельзя';
  end if;
  if p_draw_at is not null and (p_draw_at at time zone 'Asia/Almaty')::date > g.gift_date then
    raise exception 'Жеребьёвка не может быть позже даты вручения';
  end if;
  update public.groups
  set draw_at = p_draw_at,
      wishlist_deadline = case when p_draw_at is null then wishlist_deadline else (p_draw_at at time zone 'Asia/Almaty')::date end
  where id = p_group_id;
end;
$$;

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
  with ordered as (
    select
      m.user_id,
      m.is_organizer,
      m.joined_at,
      p.display_name,
      p.avatar_url,
      p.is_demo,
      row_number() over (order by m.joined_at asc, m.user_id asc) as seq
    from public.group_members m
    join public.profiles p on p.id = m.user_id
    where m.group_id = p_group_id
  )
  select
    o.user_id,
    case
      when private.is_meaningful_name(o.display_name) then trim(o.display_name)
      else 'Участник ' || o.seq::text
    end as display_name,
    o.avatar_url,
    o.is_organizer,
    o.is_demo,
    (
      select count(*)::int from public.wishlist_items w
      where w.group_id = p_group_id and w.user_id = o.user_id and not w.is_anti
    ),
    (
      select count(*)::int from public.wishlist_items w
      where w.group_id = p_group_id and w.user_id = o.user_id and w.is_anti
    )
  from ordered o
  order by o.is_organizer desc, o.joined_at asc, o.user_id asc;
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
  if auth.uid() is null or not private.is_organizer(p_group_id) then
    raise exception 'Прогресс группы видит только организатор';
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

  select avatar_url into pavatar
  from public.profiles where id = a.recipient_id;
  pname := private.group_member_name(p_group_id, a.recipient_id);

  return jsonb_build_object(
    'assignment_id', a.id,
    'bought', a.bought_at is not null,
    'received', a.received_at is not null,
    'recipient', jsonb_build_object(
      'id', a.recipient_id,
      'display_name', pname,
      'avatar_url', pavatar
    ),
    'excluded_names', coalesce((
      select jsonb_agg(private.group_member_name(p_group_id, case when e.user_a = uid then e.user_b else e.user_a end))
      from public.exclusions e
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
    rname := private.group_member_name(a.group_id, a.recipient_id);
    return jsonb_build_object(
      'assignment_id', a.id,
      'group_id', a.group_id,
      'group_name', gname,
      'role', 'giver',
      'title', rname,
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
     and (auth.uid() is null or not private.is_organizer(p_group_id)) then
    raise exception 'Исключения видит только организатор';
  end if;

  select status into st from public.groups where id = p_group_id;

  return coalesce((
    select jsonb_agg(jsonb_build_object(
      'a', private.group_member_name(p_group_id, e.user_a),
      'b', private.group_member_name(p_group_id, e.user_b),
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
    ) order by private.group_member_name(p_group_id, e.user_a))
    from public.exclusions e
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
      'giver', private.group_member_name(p_group_id, a.giver_id),
      'recipient', private.group_member_name(p_group_id, a.recipient_id)
    ) order by private.group_member_name(p_group_id, a.giver_id))
    from public.assignments a
    where a.group_id = p_group_id
  ), '[]'::jsonb);
end;
$$;

drop function if exists public.start_reveal(uuid);
create or replace function public.start_reveal(p_group_id uuid, p_force boolean default false)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  g public.groups%rowtype;
  is_before boolean;
begin
  if auth.uid() is null or not private.is_organizer(p_group_id) then
    raise exception 'Раскрытие запускает организатор';
  end if;
  select * into g from public.groups where id = p_group_id;
  if not found then
    raise exception 'Группа не найдена';
  end if;
  if g.status = 'gathering' then
    raise exception 'Сначала проведите жеребьёвку';
  end if;

  is_before := g.gift_date > (timezone('Asia/Almaty', now()))::date;
  if is_before and not coalesce(p_force, false) and not g.is_demo then
    raise exception 'День вручения ещё не наступил. Подтвердите досрочное раскрытие.';
  end if;

  if g.status <> 'revealed' then
    update public.groups
    set status = 'revealed',
        revealed_at = coalesce(revealed_at, now()),
        early_reveal = is_before
    where id = p_group_id;

    update public.group_fairness
    set revealed_at = coalesce(revealed_at, now())
    where group_id = p_group_id;
  end if;
end;
$$;

create or replace function private.build_story(p_group_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  g public.groups%rowtype;
begin
  select * into g from public.groups where id = p_group_id;
  if not found then
    return null;
  end if;

  return jsonb_build_object(
    'group', jsonb_build_object(
      'name', g.name,
      'budget_kzt', g.budget_kzt,
      'gift_date', g.gift_date,
      'revealed_at', g.revealed_at,
      'early_reveal', g.early_reveal
    ),
    'stats', jsonb_build_object(
      'members', (select count(*)::int from public.group_members where group_id = p_group_id),
      'bought', (select count(*)::int from public.assignments where group_id = p_group_id and bought_at is not null),
      'received', (select count(*)::int from public.assignments where group_id = p_group_id and received_at is not null),
      'messages', (
        select case
          when exists (select 1 from public.messages m where m.group_id = p_group_id and m.kind = 'elf')
            then (select count(*)::int from public.messages where group_id = p_group_id)
          else (select count(*)::int from public.messages where group_id = p_group_id)
             + (select count(*)::int from public.elf_questions where group_id = p_group_id)
        end
      ),
      'wishes', (select count(*)::int from public.wishlist_items where group_id = p_group_id and not is_anti)
    ),
    'pairs', coalesce((
      select jsonb_agg(jsonb_build_object(
        'giver', private.group_member_name(p_group_id, a.giver_id),
        'recipient', private.group_member_name(p_group_id, a.recipient_id),
        'gift_title', (
          select w.title from public.wishlist_items w
          where w.group_id = p_group_id and w.user_id = a.recipient_id and not w.is_anti
          order by w.created_at limit 1
        ),
        'gift_image', coalesce(
          a.thanks_photo_path,
          (
            select w.image_url from public.wishlist_items w
            where w.group_id = p_group_id and w.user_id = a.recipient_id and w.image_url is not null
            order by w.created_at limit 1
          )
        ),
        'thanks', a.thanks_text
      ) order by private.group_member_name(p_group_id, a.giver_id))
      from public.assignments a
      where a.group_id = p_group_id
    ), '[]'::jsonb)
  );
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
  photo_names text[] := '{}';
begin
  if uid is null then
    raise exception 'Нужно войти';
  end if;

  select coalesce(array_agg(distinct clean_name), '{}')
  into photo_names
  from (
    select regexp_replace(thanks_photo_path, '^https?://[^/]+/storage/v1/object/(?:public|sign)/gift-photos/([^?]+).*$', '\1') as clean_name
    from public.assignments
    where recipient_id = uid and thanks_photo_path is not null
    union
    select regexp_replace(gift_photo_path, '^https?://[^/]+/storage/v1/object/(?:public|sign)/gift-photos/([^?]+).*$', '\1') as clean_name
    from public.assignments
    where giver_id = uid and gift_photo_path is not null
  ) t
  where clean_name is not null and clean_name <> '';

  if cardinality(photo_names) > 0 then
    begin
      delete from storage.objects
      where bucket_id = 'gift-photos' and name = any(photo_names);
    exception
      when undefined_table or insufficient_privilege then null;
    end;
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

revoke all on function public.set_group_archived(uuid, boolean) from public, anon;
revoke all on function public.set_draw_schedule(uuid, timestamptz) from public, anon;
revoke all on function public.start_reveal(uuid, boolean) from public, anon;
grant execute on function public.set_group_archived(uuid, boolean) to authenticated;
grant execute on function public.set_draw_schedule(uuid, timestamptz) to authenticated;
grant execute on function public.start_reveal(uuid, boolean) to authenticated;

-- Optional pg_cron hook if pg_cron + pg_net and vault secrets are configured in Supabase project.
do $$
declare
  v_url text;
  v_secret text;
begin
  if exists (select 1 from pg_extension where extname = 'pg_cron')
     and exists (select 1 from pg_extension where extname = 'pg_net')
     and exists (select 1 from information_schema.tables where table_schema = 'vault' and table_name = 'decrypted_secrets') then
    select decrypted_secret into v_url from vault.decrypted_secrets where name = 'santa_cron_url' limit 1;
    select decrypted_secret into v_secret from vault.decrypted_secrets where name = 'santa_cron_secret' limit 1;
    if v_url is not null and v_secret is not null then
      perform cron.unschedule('santa_auto_draw_tick');
      perform cron.schedule(
        'santa_auto_draw_tick',
        '*/10 * * * *',
        format(
          $job$select net.http_post(url := %L, headers := jsonb_build_object('Authorization', 'Bearer ' || %L));$job$,
          v_url,
          v_secret
        )
      );
    end if;
  end if;
exception
  when others then null;
end $$;
