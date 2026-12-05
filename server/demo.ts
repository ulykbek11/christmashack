import type { SupabaseClient } from "@supabase/supabase-js";
import { httpError } from "./http";
import { todayAlmaty } from "./dates";

const CAST = [
  {
    slug: "aigerim",
    name: "Айгерим Смаил",
    wishes: [
      { title: "Книга про Алматы", comment: "Люблю твёрдый переплёт" },
      { title: "Шерстяные носки", comment: "Размер 37", is_anti: true },
    ],
  },
  {
    slug: "daniyar",
    name: "Данияр Смаил",
    wishes: [
      { title: "Набор чая", comment: "Без добавок со вкусом «ёлка»" },
      { title: "Кружка с надписью", is_anti: true },
    ],
  },
  {
    slug: "madina",
    name: "Мадина Омарова",
    wishes: [
      { title: "Плед в клетку", comment: "Тёплый, не колючий" },
      { title: "Свечи с резким запахом", is_anti: true },
    ],
  },
  {
    slug: "yerlan",
    name: "Ерлан Бек",
    wishes: [
      { title: "Настольная игра на компанию", comment: "До 10 000 ₸" },
      { title: "Галстук", is_anti: true },
    ],
  },
  {
    slug: "sofia",
    name: "София Ким",
    wishes: [
      { title: "Блокнот и хорошая ручка" },
      { title: "Сладости", is_anti: true },
    ],
  },
] as const;

async function ensureDemoUser(db: SupabaseClient, slug: string, name: string): Promise<string> {
  const email = `demo-${slug}@demo.secretsanta.invalid`;
  const { data: existing } = await db.from("profile_secrets").select("user_id").eq("email", email).maybeSingle();
  if (existing?.user_id) {
    await db.from("profiles").update({ display_name: name, is_demo: true }).eq("id", existing.user_id);
    return existing.user_id as string;
  }

  const { data, error } = await db.auth.admin.createUser({
    email,
    email_confirm: true,
    user_metadata: { display_name: name, is_demo: "true" },
  });
  if (error || !data.user) {
    const again = await db.from("profile_secrets").select("user_id").eq("email", email).maybeSingle();
    if (again.data?.user_id) return again.data.user_id as string;
    throw httpError(500, "Не удалось подготовить демо-участников");
  }
  await db.from("profiles").update({ display_name: name, is_demo: true }).eq("id", data.user.id);
  return data.user.id;
}

export async function seedDemo(db: SupabaseClient, organizerId: string): Promise<{ groupId: string; inviteCode: string }> {
  const { data: existing } = await db
    .from("groups")
    .select("id, invite_code")
    .eq("organizer_id", organizerId)
    .eq("is_demo", true)
    .eq("status", "gathering")
    .maybeSingle();
  if (existing?.id) {
    return { groupId: existing.id as string, inviteCode: existing.invite_code as string };
  }

  const ids: Record<string, string> = {};
  for (const person of CAST) {
    ids[person.slug] = await ensureDemoUser(db, person.slug, person.name);
  }

  const today = todayAlmaty();
  const { data: group, error } = await db
    .from("groups")
    .insert({
      name: "Демо · Снежный офис",
      budget_kzt: 10000,
      draw_at: new Date().toISOString(),
      gift_date: today,
      wishlist_deadline: today,
      organizer_id: organizerId,
      is_demo: true,
    })
    .select("id, invite_code")
    .single();
  if (error || !group) throw httpError(500, "Не удалось создать демо-группу");

  const groupId = group.id as string;
  const { error: memberError } = await db.from("group_members").insert(
    Object.values(ids).map((userId) => ({ group_id: groupId, user_id: userId, is_organizer: false })),
  );
  if (memberError) throw httpError(500, "Не удалось добавить демо-участников");

  const wishes = CAST.flatMap((person) =>
    person.wishes.map((wish) => ({
      group_id: groupId,
      user_id: ids[person.slug],
      title: wish.title,
      comment: "comment" in wish ? wish.comment : null,
      is_anti: "is_anti" in wish ? Boolean(wish.is_anti) : false,
    })),
  );
  const { error: wishError } = await db.from("wishlist_items").insert(wishes);
  if (wishError) throw httpError(500, "Не удалось заполнить демо-вишлисты");

  const { error: exclusionError } = await db.from("exclusions").insert({
    group_id: groupId,
    user_a: ids.aigerim,
    user_b: ids.daniyar,
  });
  if (exclusionError) throw httpError(500, "Не удалось записать демо-исключение");

  return { groupId, inviteCode: group.invite_code as string };
}
