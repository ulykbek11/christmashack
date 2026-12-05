import type { SupabaseClient } from "@supabase/supabase-js";
import { httpError } from "./http.js";
import { todayAlmaty } from "./dates.js";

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

const NOTES = [
  "Спасибо — попали точно в желание.",
  "Упаковка была отдельным подарком. Спасибо!",
  "Не ждал такого, и это лучшее в этом году.",
  "Оставлю себе на видном месте.",
];

export async function playoutDemo(db: SupabaseClient, organizerId: string, groupId: string): Promise<void> {
  const { data: group } = await db.from("groups").select("organizer_id, is_demo, status").eq("id", groupId).maybeSingle();
  if (!group?.is_demo || group.organizer_id !== organizerId) throw httpError(403, "Это только для вашей демо-группы");
  if (group.status === "gathering") throw httpError(409, "Сначала проведите жеребьёвку");

  const { data: rows } = await db.from("assignments").select("id, giver_id, recipient_id").eq("group_id", groupId);
  const ids = [...new Set((rows ?? []).flatMap((row) => [row.giver_id as string, row.recipient_id as string]))];
  const { data: profiles } = await db.from("profiles").select("id, is_demo").in("id", ids);
  const demoIds = new Set((profiles ?? []).filter((profile) => profile.is_demo).map((profile) => profile.id as string));
  const now = new Date().toISOString();
  let note = 0;
  for (const row of rows ?? []) {
    const patch: { bought_at?: string; received_at?: string; thanks_text?: string } = {};
    if (demoIds.has(row.giver_id as string)) patch.bought_at = now;
    if (demoIds.has(row.recipient_id as string)) {
      patch.received_at = now;
      patch.thanks_text = NOTES[note % NOTES.length];
      note += 1;
    }
    if (Object.keys(patch).length) await db.from("assignments").update(patch).eq("id", row.id);
  }
}
