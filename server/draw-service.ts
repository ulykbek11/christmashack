import type { SupabaseClient } from "@supabase/supabase-js";
import { drawResponseForActor, drawSecretSanta } from "../shared/draw.js";
import { httpError } from "./http.js";
import { notifyDraw } from "./notify.js";

type GroupRow = {
  id: string;
  name: string;
  budget_kzt: number;
  gift_date: string;
  organizer_id: string;
  status: string;
  telegram_chat_id: string | null;
};

export type ExclusionSeal = { a: string; b: string; respected: boolean | null };

export type DrawPayload = {
  ok: true;
  already: boolean;
  recipient: { id: string; display_name: string; avatar_url: string | null } | null;
  exclusions: ExclusionSeal[];
};

async function actorRecipient(
  db: SupabaseClient,
  groupId: string,
  actorId: string,
): Promise<DrawPayload["recipient"]> {
  const { data: assignment } = await db
    .from("assignments")
    .select("recipient_id")
    .eq("group_id", groupId)
    .eq("giver_id", actorId)
    .maybeSingle();
  if (!assignment?.recipient_id) return null;
  const { data: profile } = await db
    .from("profiles")
    .select("id, display_name, avatar_url")
    .eq("id", assignment.recipient_id)
    .maybeSingle();
  return {
    id: assignment.recipient_id as string,
    display_name: (profile?.display_name as string) || "Участник",
    avatar_url: (profile?.avatar_url as string | null) ?? null,
  };
}

async function seals(db: SupabaseClient, groupId: string, status: string): Promise<ExclusionSeal[]> {
  const { data: exclusions } = await db.from("exclusions").select("user_a, user_b").eq("group_id", groupId);
  const rows = exclusions ?? [];
  if (!rows.length) return [];
  const ids = [...new Set(rows.flatMap((row) => [row.user_a as string, row.user_b as string]))];
  const { data: profiles } = await db.from("profiles").select("id, display_name").in("id", ids);
  const names = new Map((profiles ?? []).map((row) => [row.id as string, row.display_name as string]));

  let pairs: { giver_id: string; recipient_id: string }[] = [];
  if (status !== "gathering") {
    const { data } = await db.from("assignments").select("giver_id, recipient_id").eq("group_id", groupId);
    pairs = (data ?? []) as { giver_id: string; recipient_id: string }[];
  }

  return rows.map((row) => {
    const a = row.user_a as string;
    const b = row.user_b as string;
    const respected =
      status === "gathering"
        ? null
        : !pairs.some(
            (pair) =>
              (pair.giver_id === a && pair.recipient_id === b) || (pair.giver_id === b && pair.recipient_id === a),
          );
    return { a: names.get(a) || "Участник", b: names.get(b) || "Участник", respected };
  });
}

export async function performDraw(db: SupabaseClient, groupId: string, actorId: string): Promise<DrawPayload> {
  const { data: group, error } = await db.from("groups").select("*").eq("id", groupId).maybeSingle();
  if (error || !group) throw httpError(404, "Группа не найдена");
  const row = group as GroupRow;
  if (row.organizer_id !== actorId) throw httpError(403, "Жеребьёвку запускает организатор");

  if (row.status !== "gathering") {
    return {
      ok: true,
      already: true,
      recipient: await actorRecipient(db, groupId, actorId),
      exclusions: await seals(db, groupId, row.status),
    };
  }

  const { data: members, error: memberError } = await db.from("group_members").select("user_id").eq("group_id", groupId);
  if (memberError) throw httpError(500, "Не удалось прочитать участников");
  const people = (members ?? []).map((member) => member.user_id as string);

  const { data: exclusions, error: exclusionError } = await db
    .from("exclusions")
    .select("user_a, user_b")
    .eq("group_id", groupId);
  if (exclusionError) throw httpError(500, "Не удалось прочитать исключения");

  const result = drawSecretSanta(
    people,
    (exclusions ?? []).map((item) => [item.user_a as string, item.user_b as string]),
  );
  if (!result.ok) throw httpError(409, result.message);

  const { error: applyError } = await db.rpc("apply_draw", {
    p_group_id: groupId,
    p_pairs: result.pairs,
  });

  if (applyError) {
    if (applyError.message.includes("already_drawn")) {
      return {
        ok: true,
        already: true,
        recipient: await actorRecipient(db, groupId, actorId),
        exclusions: await seals(db, groupId, "drawn"),
      };
    }
    console.error("apply_draw", applyError.message);
    throw httpError(409, "Не удалось сохранить жеребьёвку. Обновите страницу и попробуйте ещё раз.");
  }

  const { data: profiles } = await db
    .from("profiles")
    .select("id, display_name, avatar_url")
    .in(
      "id",
      result.pairs.flatMap((pair) => [pair.giver, pair.recipient]),
    );
  const names: Record<string, string> = {};
  const avatars = new Map<string, string | null>();
  for (const profile of profiles ?? []) {
    names[profile.id as string] = profile.display_name as string;
    avatars.set(profile.id as string, (profile.avatar_url as string | null) ?? null);
  }
  const mine = drawResponseForActor(actorId, result.pairs, names);

  try {
    await notifyDraw(db, row, result.pairs);
  } catch (notifyError) {
    console.error("notify draw", notifyError instanceof Error ? notifyError.message : "error");
  }

  return {
    ok: true,
    already: false,
    recipient: mine.recipient
      ? { ...mine.recipient, avatar_url: avatars.get(mine.recipient.id) ?? null }
      : null,
    exclusions: result.pairs
      ? (exclusions ?? []).map((item) => ({
          a: names[item.user_a as string] || "Участник",
          b: names[item.user_b as string] || "Участник",
          respected: !result.pairs.some(
            (pair) =>
              (pair.giver === item.user_a && pair.recipient === item.user_b) ||
              (pair.giver === item.user_b && pair.recipient === item.user_a),
          ),
        }))
      : [],
  };
}
