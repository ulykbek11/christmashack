-- Anonymous delivery preferences (with pickup points & hidden phone) and group gift pool accounting.

alter table public.assignments
  add column if not exists tracking_code text,
  add column if not exists shipped_at timestamptz;

create table if not exists public.group_delivery_preferences (
  id uuid primary key default gen_random_uuid(),
  group_id uuid not null references public.groups(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  city text not null default '',
  pickup_point text not null default '',
  courier_note text not null default '',
  contact_phone text not null default '',
  hide_phone boolean not null default true,
  lat double precision,
  lon double precision,
  dgis_id text,
  updated_at timestamptz not null default now(),
  unique (group_id, user_id),
  check (char_length(city) <= 120),
  check (char_length(pickup_point) <= 300),
  check (char_length(courier_note) <= 300),
  check (char_length(contact_phone) <= 40),
  check (dgis_id is null or char_length(dgis_id) <= 80)
);

create index if not exists group_delivery_prefs_user_idx
  on public.group_delivery_preferences (user_id);

drop trigger if exists touch_group_delivery_prefs_updated_at on public.group_delivery_preferences;
create trigger touch_group_delivery_prefs_updated_at
  before update on public.group_delivery_preferences
  for each row execute function public.touch_updated_at();

alter table public.group_delivery_preferences enable row level security;

drop policy if exists delivery_self_select on public.group_delivery_preferences;
drop policy if exists delivery_self_insert on public.group_delivery_preferences;
drop policy if exists delivery_self_update on public.group_delivery_preferences;
drop policy if exists delivery_self_delete on public.group_delivery_preferences;

create policy delivery_self_select on public.group_delivery_preferences
  for select to authenticated
  using (user_id = (select auth.uid()) and (select private.is_member(group_id)));

create policy delivery_self_insert on public.group_delivery_preferences
  for insert to authenticated
  with check (user_id = (select auth.uid()) and (select private.is_member(group_id)));

create policy delivery_self_update on public.group_delivery_preferences
  for update to authenticated
  using (user_id = (select auth.uid()) and (select private.is_member(group_id)))
  with check (user_id = (select auth.uid()) and (select private.is_member(group_id)));

create policy delivery_self_delete on public.group_delivery_preferences
  for delete to authenticated
  using (user_id = (select auth.uid()));

revoke all on public.group_delivery_preferences from anon, authenticated;
grant select, insert, update, delete on public.group_delivery_preferences to authenticated;

create or replace function public.my_santa_delivery(p_group_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  uid uuid := auth.uid();
  pref public.group_delivery_preferences%rowtype;
  track text;
  shipped timestamptz;
begin
  if uid is null or not private.is_member(p_group_id) then
    raise exception 'Нет доступа';
  end if;

  select * into pref
  from public.group_delivery_preferences
  where group_id = p_group_id and user_id = uid;

  select a.tracking_code, a.shipped_at
    into track, shipped
  from public.assignments a
  where a.group_id = p_group_id and a.recipient_id = uid;

  return jsonb_build_object(
    'city', coalesce(pref.city, ''),
    'pickup_point', coalesce(pref.pickup_point, ''),
    'courier_note', coalesce(pref.courier_note, ''),
    'contact_phone', coalesce(pref.contact_phone, ''),
    'hide_phone', coalesce(pref.hide_phone, true),
    'lat', pref.lat,
    'lon', pref.lon,
    'dgis_id', pref.dgis_id,
    'tracking_code', track,
    'shipped_at', shipped
  );
end;
$$;

create or replace function public.recipient_delivery(p_group_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  uid uuid := auth.uid();
  a public.assignments%rowtype;
  pref public.group_delivery_preferences%rowtype;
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

  select * into pref
  from public.group_delivery_preferences
  where group_id = p_group_id and user_id = a.recipient_id;

  return jsonb_build_object(
    'assignment_id', a.id,
    'has_address', (coalesce(nullif(trim(pref.city), ''), '') <> '' or coalesce(nullif(trim(pref.pickup_point), ''), '') <> ''),
    'city', coalesce(pref.city, ''),
    'pickup_point', coalesce(pref.pickup_point, ''),
    'courier_note', coalesce(pref.courier_note, ''),
    'hide_phone', coalesce(pref.hide_phone, true),
    'contact_phone', case
      when coalesce(pref.hide_phone, true) then null
      else nullif(trim(pref.contact_phone), '')
    end,
    'lat', pref.lat,
    'lon', pref.lon,
    'dgis_id', pref.dgis_id,
    'tracking_code', a.tracking_code,
    'shipped_at', a.shipped_at
  );
end;
$$;

revoke all on function public.my_santa_delivery(uuid) from public, anon;
revoke all on function public.recipient_delivery(uuid) from public, anon;
grant execute on function public.my_santa_delivery(uuid) to authenticated;
grant execute on function public.recipient_delivery(uuid) to authenticated;

-- ---------------------------------------------------------------------------
-- Group gift pool (no real payments: pledge & paid status accounting)
-- ---------------------------------------------------------------------------

create table if not exists public.group_pools (
  id uuid primary key default gen_random_uuid(),
  group_id uuid not null references public.groups(id) on delete cascade,
  creator_id uuid not null references public.profiles(id) on delete cascade,
  title text not null check (char_length(trim(title)) between 2 and 140),
  target_amount_kzt integer not null check (target_amount_kzt between 500 and 100000000),
  note text not null default '' check (char_length(note) <= 300),
  is_closed boolean not null default false,
  created_at timestamptz not null default now()
);

create index if not exists group_pools_group_idx
  on public.group_pools (group_id, created_at desc);

create table if not exists public.group_pool_contributions (
  id uuid primary key default gen_random_uuid(),
  pool_id uuid not null references public.group_pools(id) on delete cascade,
  group_id uuid not null references public.groups(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  amount_kzt integer not null check (amount_kzt between 100 and 100000000),
  status text not null default 'pledged' check (status in ('pledged', 'paid')),
  updated_at timestamptz not null default now(),
  unique (pool_id, user_id)
);

create index if not exists group_pool_contrib_pool_idx
  on public.group_pool_contributions (pool_id, updated_at desc);

create index if not exists group_pool_contrib_user_idx
  on public.group_pool_contributions (user_id);

drop trigger if exists touch_group_pool_contrib_updated_at on public.group_pool_contributions;
create trigger touch_group_pool_contrib_updated_at
  before update on public.group_pool_contributions
  for each row execute function public.touch_updated_at();

alter table public.group_pools enable row level security;
alter table public.group_pool_contributions enable row level security;

drop policy if exists group_pools_select on public.group_pools;
drop policy if exists group_pools_insert on public.group_pools;
drop policy if exists group_pools_update on public.group_pools;
drop policy if exists group_pools_delete on public.group_pools;

create policy group_pools_select on public.group_pools
  for select to authenticated
  using ((select private.is_member(group_id)));

create policy group_pools_insert on public.group_pools
  for insert to authenticated
  with check (creator_id = (select auth.uid()) and (select private.is_member(group_id)));

create policy group_pools_update on public.group_pools
  for update to authenticated
  using (
    (creator_id = (select auth.uid()) or (select private.is_organizer(group_id)))
    and (select private.is_member(group_id))
  )
  with check (
    (creator_id = (select auth.uid()) or (select private.is_organizer(group_id)))
    and (select private.is_member(group_id))
  );

create policy group_pools_delete on public.group_pools
  for delete to authenticated
  using (
    (creator_id = (select auth.uid()) or (select private.is_organizer(group_id)))
    and (select private.is_member(group_id))
  );

drop policy if exists group_pool_contrib_select on public.group_pool_contributions;
drop policy if exists group_pool_contrib_insert on public.group_pool_contributions;
drop policy if exists group_pool_contrib_update on public.group_pool_contributions;
drop policy if exists group_pool_contrib_delete on public.group_pool_contributions;

create policy group_pool_contrib_select on public.group_pool_contributions
  for select to authenticated
  using ((select private.is_member(group_id)));

create policy group_pool_contrib_insert on public.group_pool_contributions
  for insert to authenticated
  with check (user_id = (select auth.uid()) and (select private.is_member(group_id)));

create policy group_pool_contrib_update on public.group_pool_contributions
  for update to authenticated
  using (
    user_id = (select auth.uid())
    or exists (
      select 1 from public.group_pools p
      where p.id = pool_id
        and (p.creator_id = (select auth.uid()) or (select private.is_organizer(p.group_id)))
    )
  )
  with check (
    (select private.is_member(group_id))
    and (
      user_id = (select auth.uid())
      or exists (
        select 1 from public.group_pools p
        where p.id = pool_id
          and (p.creator_id = (select auth.uid()) or (select private.is_organizer(p.group_id)))
      )
    )
  );

create policy group_pool_contrib_delete on public.group_pool_contributions
  for delete to authenticated
  using (
    user_id = (select auth.uid())
    or exists (
      select 1 from public.group_pools p
      where p.id = pool_id
        and (p.creator_id = (select auth.uid()) or (select private.is_organizer(p.group_id)))
    )
  );

revoke all on public.group_pools from anon, authenticated;
revoke all on public.group_pool_contributions from anon, authenticated;
grant select, insert, update, delete on public.group_pools to authenticated;
grant select, insert, update, delete on public.group_pool_contributions to authenticated;

-- Extend wipe_my_data so personal delivery preferences and pool pledges are removed.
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

  delete from public.group_delivery_preferences where user_id = uid;
  delete from public.group_pool_contributions where user_id = uid;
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
