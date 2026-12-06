import type { SupabaseClient } from "@supabase/supabase-js";
import { httpError } from "./http.js";
import { resolveUserLocale } from "./i18n.js";
import { resolveGroupNames } from "./notify.js";

export type PoolContributionItem = {
  userId: string;
  displayName: string;
  amountKzt: number;
  status: "pledged" | "paid";
};

export type GroupPoolItem = {
  id: string;
  title: string;
  targetAmountKzt: number;
  note: string;
  creatorId: string;
  creatorName: string;
  isClosed: boolean;
  pledgedKzt: number;
  paidKzt: number;
  contributions: PoolContributionItem[];
};

async function requireMemberRole(
  db: SupabaseClient,
  groupId: string,
  actorId: string,
): Promise<{ isOrganizer: boolean }> {
  const { data: member } = await db
    .from("group_members")
    .select("is_organizer")
    .eq("group_id", groupId)
    .eq("user_id", actorId)
    .maybeSingle();
  if (!member) throw httpError(403, "Нет доступа к группе");
  return { isOrganizer: Boolean(member.is_organizer) };
}

export async function listGroupPools(
  db: SupabaseClient,
  groupId: string,
  actorId: string,
): Promise<GroupPoolItem[]> {
  await requireMemberRole(db, groupId, actorId);
  const locale = await resolveUserLocale(db, actorId);
  const [{ data: pools }, { data: contribs }, names] = await Promise.all([
    db
      .from("group_pools")
      .select("id, creator_id, title, target_amount_kzt, note, is_closed, created_at")
      .eq("group_id", groupId)
      .order("created_at", { ascending: false }),
    db
      .from("group_pool_contributions")
      .select("pool_id, user_id, amount_kzt, status, updated_at")
      .eq("group_id", groupId)
      .order("updated_at", { ascending: false }),
    resolveGroupNames(db, groupId, locale),
  ]);

  const contribRows = (contribs ?? []) as {
    pool_id: string;
    user_id: string;
    amount_kzt: number;
    status: "pledged" | "paid";
  }[];

  return ((pools ?? []) as {
    id: string;
    creator_id: string;
    title: string;
    target_amount_kzt: number;
    note: string | null;
    is_closed: boolean;
  }[]).map((pool) => {
    const mine = contribRows.filter((c) => c.pool_id === pool.id);
    const paidKzt = mine.filter((c) => c.status === "paid").reduce((sum, c) => sum + Number(c.amount_kzt || 0), 0);
    const pledgedKzt = mine.reduce((sum, c) => sum + Number(c.amount_kzt || 0), 0);
    return {
      id: pool.id,
      title: pool.title,
      targetAmountKzt: Number(pool.target_amount_kzt),
      note: pool.note ?? "",
      creatorId: pool.creator_id,
      creatorName: names.get(pool.creator_id) || "Участник",
      isClosed: Boolean(pool.is_closed),
      pledgedKzt,
      paidKzt,
      contributions: mine.map((c) => ({
        userId: c.user_id,
        displayName: names.get(c.user_id) || "Участник",
        amountKzt: Number(c.amount_kzt),
        status: c.status === "paid" ? "paid" : "pledged",
      })),
    };
  });
}

export async function createGroupPool(
  db: SupabaseClient,
  groupId: string,
  actorId: string,
  input: { title?: string; targetAmountKzt?: number; note?: string },
): Promise<GroupPoolItem[]> {
  await requireMemberRole(db, groupId, actorId);
  const title = (input.title ?? "").trim().slice(0, 140);
  if (title.length < 2) throw httpError(400, "Укажите название общего подарка");

  const target = Math.round(Number(input.targetAmountKzt ?? 0));
  if (!Number.isFinite(target) || target < 500 || target > 100_000_000) {
    throw httpError(400, "Укажите цель от 500 ₸");
  }

  const note = (input.note ?? "").trim().slice(0, 300);
  const { error } = await db.from("group_pools").insert({
    group_id: groupId,
    creator_id: actorId,
    title,
    target_amount_kzt: target,
    note,
  });
  if (error) throw httpError(500, "Не удалось создать складчину");
  return listGroupPools(db, groupId, actorId);
}

export async function pledgeGroupPool(
  db: SupabaseClient,
  groupId: string,
  actorId: string,
  poolId: string,
  amountKzt: number,
): Promise<GroupPoolItem[]> {
  await requireMemberRole(db, groupId, actorId);
  const { data: pool } = await db
    .from("group_pools")
    .select("id, group_id, is_closed")
    .eq("id", poolId)
    .maybeSingle();
  if (!pool || pool.group_id !== groupId) throw httpError(404, "Складчина не найдена");
  if (pool.is_closed) throw httpError(409, "Сбор уже закрыт");

  const cleanAmount = Math.round(Number(amountKzt));
  if (!Number.isFinite(cleanAmount) || cleanAmount < 100 || cleanAmount > 100_000_000) {
    throw httpError(400, "Укажите сумму от 100 ₸");
  }

  const { error } = await db.from("group_pool_contributions").upsert(
    {
      pool_id: poolId,
      group_id: groupId,
      user_id: actorId,
      amount_kzt: cleanAmount,
      status: "pledged",
    },
    { onConflict: "pool_id,user_id" },
  );
  if (error) throw httpError(500, "Не удалось записать взнос");
  return listGroupPools(db, groupId, actorId);
}

export async function setPoolContributionStatus(
  db: SupabaseClient,
  groupId: string,
  actorId: string,
  poolId: string,
  targetUserId: string,
  status: "pledged" | "paid",
): Promise<GroupPoolItem[]> {
  const { isOrganizer } = await requireMemberRole(db, groupId, actorId);
  const { data: pool } = await db
    .from("group_pools")
    .select("id, group_id, creator_id")
    .eq("id", poolId)
    .maybeSingle();
  if (!pool || pool.group_id !== groupId) throw httpError(404, "Складчина не найдена");

  const canManage = targetUserId === actorId || pool.creator_id === actorId || isOrganizer;
  if (!canManage) throw httpError(403, "Недостаточно прав");

  const nextStatus = status === "paid" ? "paid" : "pledged";
  const { error } = await db
    .from("group_pool_contributions")
    .update({ status: nextStatus })
    .eq("pool_id", poolId)
    .eq("user_id", targetUserId);
  if (error) throw httpError(500, "Не удалось обновить статус");
  return listGroupPools(db, groupId, actorId);
}

export async function leaveGroupPool(
  db: SupabaseClient,
  groupId: string,
  actorId: string,
  poolId: string,
): Promise<GroupPoolItem[]> {
  await requireMemberRole(db, groupId, actorId);
  await db.from("group_pool_contributions").delete().eq("pool_id", poolId).eq("user_id", actorId);
  return listGroupPools(db, groupId, actorId);
}

export async function toggleGroupPoolClosed(
  db: SupabaseClient,
  groupId: string,
  actorId: string,
  poolId: string,
  isClosed: boolean,
): Promise<GroupPoolItem[]> {
  const { isOrganizer } = await requireMemberRole(db, groupId, actorId);
  const { data: pool } = await db
    .from("group_pools")
    .select("id, group_id, creator_id")
    .eq("id", poolId)
    .maybeSingle();
  if (!pool || pool.group_id !== groupId) throw httpError(404, "Складчина не найдена");
  if (pool.creator_id !== actorId && !isOrganizer) throw httpError(403, "Закрыть сбор может создатель или организатор");

  const { error } = await db.from("group_pools").update({ is_closed: Boolean(isClosed) }).eq("id", poolId);
  if (error) throw httpError(500, "Не удалось обновить сбор");
  return listGroupPools(db, groupId, actorId);
}

export async function deleteGroupPool(
  db: SupabaseClient,
  groupId: string,
  actorId: string,
  poolId: string,
): Promise<GroupPoolItem[]> {
  const { isOrganizer } = await requireMemberRole(db, groupId, actorId);
  const { data: pool } = await db
    .from("group_pools")
    .select("id, group_id, creator_id")
    .eq("id", poolId)
    .maybeSingle();
  if (!pool || pool.group_id !== groupId) throw httpError(404, "Складчина не найдена");
  if (pool.creator_id !== actorId && !isOrganizer) throw httpError(403, "Удалить сбор может создатель или организатор");

  const { error } = await db.from("group_pools").delete().eq("id", poolId);
  if (error) throw httpError(500, "Не удалось удалить сбор");
  return listGroupPools(db, groupId, actorId);
}
