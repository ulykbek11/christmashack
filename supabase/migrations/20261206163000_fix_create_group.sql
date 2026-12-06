-- Allow manual draw (p_draw_at is null) in create_group RPC as well.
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
  if p_gift_date is null then
    raise exception 'Нужна дата вручения подарков';
  end if;
  if p_draw_at is not null and (p_draw_at at time zone 'Asia/Almaty')::date > p_gift_date then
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
