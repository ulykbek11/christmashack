-- Благодарность, история вечера и публичная ссылка после раскрытия.
-- До status = revealed функция истории ничего не отдаёт.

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
      'gift_date', g.gift_date
    ),
    'stats', jsonb_build_object(
      'members', (select count(*)::int from public.group_members where group_id = p_group_id),
      'bought', (select count(*)::int from public.assignments where group_id = p_group_id and bought_at is not null),
      'received', (select count(*)::int from public.assignments where group_id = p_group_id and received_at is not null),
      'messages', (select count(*)::int from public.messages where group_id = p_group_id),
      'wishes', (select count(*)::int from public.wishlist_items where group_id = p_group_id and not is_anti)
    ),
    'pairs', coalesce((
      select jsonb_agg(jsonb_build_object(
        'giver', pg.display_name,
        'recipient', pr.display_name,
        'gift_title', (
          select w.title from public.wishlist_items w
          where w.group_id = p_group_id and w.user_id = a.recipient_id and not w.is_anti
          order by w.created_at limit 1
        ),
        'gift_image', (
          select w.image_url from public.wishlist_items w
          where w.group_id = p_group_id and w.user_id = a.recipient_id and w.image_url is not null
          order by w.created_at limit 1
        ),
        'thanks', a.thanks_text
      ) order by pg.display_name)
      from public.assignments a
      join public.profiles pg on pg.id = a.giver_id
      join public.profiles pr on pr.id = a.recipient_id
      where a.group_id = p_group_id
    ), '[]'::jsonb)
  );
end;
$$;

revoke all on function private.build_story(uuid) from public, anon, authenticated;

create or replace function public.set_thanks(p_assignment_id uuid, p_text text)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  clean text := left(trim(coalesce(p_text, '')), 500);
begin
  if auth.uid() is null then
    raise exception 'Нужно войти';
  end if;
  update public.assignments
    set thanks_text = nullif(clean, '')
    where id = p_assignment_id and recipient_id = auth.uid();
  if not found then
    raise exception 'Благодарность пишет получатель';
  end if;
end;
$$;

create or replace function public.reveal_story(p_group_id uuid)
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
    raise exception 'История откроется после раскрытия пар';
  end if;
  return private.build_story(p_group_id);
end;
$$;

create or replace function public.publish_story(p_group_id uuid)
returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  token text;
  st text;
begin
  if auth.uid() is null or not private.is_organizer(p_group_id) then
    raise exception 'Ссылку создаёт организатор';
  end if;
  select status, share_token into st, token from public.groups where id = p_group_id;
  if st <> 'revealed' then
    raise exception 'Сначала раскройте пары';
  end if;
  if token is null then
    token := gen_random_uuid()::text;
    update public.groups set share_token = token where id = p_group_id;
  end if;
  return token;
end;
$$;

create or replace function public.story_by_token(p_token text)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  gid uuid;
begin
  if p_token is null or length(trim(p_token)) < 8 then
    raise exception 'История не найдена';
  end if;
  select id into gid from public.groups where share_token = trim(p_token) and status = 'revealed';
  if gid is null then
    raise exception 'История не найдена';
  end if;
  return private.build_story(gid);
end;
$$;

revoke all on function public.set_thanks(uuid, text) from public, anon;
revoke all on function public.reveal_story(uuid) from public, anon;
revoke all on function public.publish_story(uuid) from public, anon;
revoke all on function public.story_by_token(text) from public;
grant execute on function public.set_thanks(uuid, text) to authenticated;
grant execute on function public.reveal_story(uuid) to authenticated;
grant execute on function public.publish_story(uuid) to authenticated;
grant execute on function public.story_by_token(text) to anon, authenticated;
