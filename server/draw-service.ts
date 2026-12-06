import { createHash, randomBytes } from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
import { canonicalDrawInput, drawResponseForActor, drawSecretSanta, seededRng } from "../shared/draw.js";
import { sanitizeDisplayName } from "../shared/telegram.js";
import { httpError } from "./http.js";
import { notifyDraw } from "./notify.js";

type GroupRow = {
  id: string;
  name: string;
  budget_kzt: number;
  gift_date: string;
  revealed_at: string | null;
  organizer_id: string;
  status: string;
  telegram_chat_id: string | null;
  share_token: string | null;
};

export type ExclusionSeal = { a: string; b: string; respected: boolean | null };

export type DrawPayload = {
  ok: true;
  already: boolean;
  commitmentHash: string;
  recipient: { id: string; display_name: string; avatar_url: string | null } | null;
  exclusions: ExclusionSeal[];
};

export type FairPayload = {
  ok: true;
  commitmentHash: string;
  seed: string | null;
  participants: string[];
  exclusions: [string, string][];
  pairs: { giver: string; recipient: string }[] | null;
  status: string;
};

export type StoryPayload = {
  group: { name: string; budget_kzt: number; gift_date: string; revealed_at: string | null };
  stats: { members: number; bought: number; received: number; messages: number; wishes: number };
  pairs: {
    giver: string;
    recipient: string;
    gift_title: string | null;
    gift_image: string | null;
    thanks: string | null;
  }[];
};

function sha256Hex(value: string): string {
  return createHash("sha256").update(value).digest("hex");
}

async function ensureFairCommitment(
  db: SupabaseClient,
  groupId: string,
): Promise<{ commitmentHash: string; seed: string }> {
  const { data: rows } = await db
    .from("notification_log")
    .select("kind")
    .eq("group_id", groupId)
    .is("user_id", null)
    .or("kind.like.fair_commit:%,kind.like.fair_seed:%");

  const commitRow = (rows ?? []).find((r) => String(r.kind).startsWith("fair_commit:"));
  const seedRow = (rows ?? []).find((r) => String(r.kind).startsWith("fair_seed:"));

  if (commitRow && seedRow) {
    return {
      commitmentHash: String(commitRow.kind).slice("fair_commit:".length),
      seed: String(seedRow.kind).slice("fair_seed:".length),
    };
  }

  const seed = randomBytes(16).toString("hex");
  const commitmentHash = sha256Hex(seed);
  await db.from("notification_log").insert([
    { group_id: groupId, user_id: null, kind: `fair_commit:${commitmentHash}` },
    { group_id: groupId, user_id: null, kind: `fair_seed:${seed}` },
  ]);
  return { commitmentHash, seed };
}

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
    display_name: sanitizeDisplayName(profile?.display_name as string | null, null, assignment.recipient_id as string),
    avatar_url: (profile?.avatar_url as string | null) ?? null,
  };
}

async function seals(db: SupabaseClient, groupId: string, status: string): Promise<ExclusionSeal[]> {
  const { data: exclusions } = await db.from("exclusions").select("user_a, user_b").eq("group_id", groupId);
  const rows = exclusions ?? [];
  if (!rows.length) return [];
  const ids = [...new Set(rows.flatMap((row) => [row.user_a as string, row.user_b as string]))];
  const { data: profiles } = await db.from("profiles").select("id, display_name").in("id", ids);
  const names = new Map(
    (profiles ?? []).map((row) => [
      row.id as string,
      sanitizeDisplayName(row.display_name as string | null, null, row.id as string),
    ]),
  );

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

  const { commitmentHash, seed } = await ensureFairCommitment(db, groupId);

  if (row.status !== "gathering") {
    return {
      ok: true,
      already: true,
      commitmentHash,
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

  const canonical = canonicalDrawInput(
    people,
    (exclusions ?? []).map((item) => [item.user_a as string, item.user_b as string]),
  );
  const result = drawSecretSanta(canonical.participants, canonical.exclusions, seededRng(seed));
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
        commitmentHash,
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
    const uid = profile.id as string;
    names[uid] = sanitizeDisplayName(profile.display_name as string | null, null, uid);
    avatars.set(uid, (profile.avatar_url as string | null) ?? null);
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
    commitmentHash,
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

export async function getFairInfo(db: SupabaseClient, groupId: string, actorId: string): Promise<FairPayload> {
  const { data: member } = await db
    .from("group_members")
    .select("user_id")
    .eq("group_id", groupId)
    .eq("user_id", actorId)
    .maybeSingle();
  if (!member) throw httpError(403, "Нет доступа");

  const { data: group } = await db.from("groups").select("status").eq("id", groupId).maybeSingle();
  if (!group) throw httpError(404, "Группа не найдена");

  const { commitmentHash, seed } = await ensureFairCommitment(db, groupId);
  if (group.status !== "revealed") {
    return {
      ok: true,
      commitmentHash,
      seed: null,
      participants: [],
      exclusions: [],
      pairs: null,
      status: group.status as string,
    };
  }

  const [{ data: members }, { data: exclusions }, { data: assignments }] = await Promise.all([
    db.from("group_members").select("user_id").eq("group_id", groupId),
    db.from("exclusions").select("user_a, user_b").eq("group_id", groupId),
    db.from("assignments").select("giver_id, recipient_id").eq("group_id", groupId),
  ]);

  const canonical = canonicalDrawInput(
    (members ?? []).map((m) => m.user_id as string),
    (exclusions ?? []).map((e) => [e.user_a as string, e.user_b as string]),
  );

  return {
    ok: true,
    commitmentHash,
    seed,
    participants: canonical.participants,
    exclusions: canonical.exclusions,
    pairs: (assignments ?? []).map((a) => ({
      giver: a.giver_id as string,
      recipient: a.recipient_id as string,
    })),
    status: group.status as string,
  };
}

export async function getSantaMeta(
  db: SupabaseClient,
  groupId: string,
  actorId: string,
): Promise<{ thanksText: string; thanksPhoto: string | null }> {
  const { data } = await db
    .from("assignments")
    .select("thanks_text, thanks_photo_path")
    .eq("group_id", groupId)
    .eq("recipient_id", actorId)
    .maybeSingle();
  return {
    thanksText: (data?.thanks_text as string | null) ?? "",
    thanksPhoto: (data?.thanks_photo_path as string | null) ?? null,
  };
}

export async function revealGroupEarly(db: SupabaseClient, groupId: string, actorId: string): Promise<{ ok: true }> {
  const { data: group } = await db
    .from("groups")
    .select("id, organizer_id, status, revealed_at")
    .eq("id", groupId)
    .maybeSingle();
  if (!group) throw httpError(404, "Группа не найдена");
  if (group.organizer_id !== actorId) throw httpError(403, "Раскрытие запускает организатор");
  if (group.status === "gathering") throw httpError(400, "Сначала проведите жеребьёвку");

  if (group.status !== "revealed") {
    const { error } = await db
      .from("groups")
      .update({
        status: "revealed",
        revealed_at: (group.revealed_at as string | null) || new Date().toISOString(),
      })
      .eq("id", groupId);
    if (error) throw httpError(500, "Не удалось раскрыть пары");
  }
  return { ok: true };
}

export async function buildStoryServer(
  db: SupabaseClient,
  opts: { groupId?: string; actorId?: string | null; publicToken?: string | null },
): Promise<StoryPayload> {
  let group: GroupRow | null = null;
  if (opts.publicToken) {
    const clean = opts.publicToken.trim();
    if (clean.length < 8) throw httpError(404, "История не найдена");
    const { data } = await db
      .from("groups")
      .select("id, name, budget_kzt, gift_date, revealed_at, organizer_id, status, telegram_chat_id, share_token")
      .eq("share_token", clean)
      .eq("status", "revealed")
      .maybeSingle();
    group = (data as GroupRow | null) ?? null;
  } else if (opts.groupId && opts.actorId) {
    const { data: member } = await db
      .from("group_members")
      .select("user_id")
      .eq("group_id", opts.groupId)
      .eq("user_id", opts.actorId)
      .maybeSingle();
    if (!member) throw httpError(403, "Нет доступа");
    const { data } = await db
      .from("groups")
      .select("id, name, budget_kzt, gift_date, revealed_at, organizer_id, status, telegram_chat_id, share_token")
      .eq("id", opts.groupId)
      .maybeSingle();
    group = (data as GroupRow | null) ?? null;
  }

  if (!group) throw httpError(404, "История не найдена");
  if (group.status !== "revealed") throw httpError(403, "История откроется после раскрытия пар");

  const gid = group.id;
  const [{ count: memberCount }, { data: assignments }, { data: wishes }, { data: messages }, { data: elfs }] = await Promise.all([
    db.from("group_members").select("user_id", { count: "exact", head: true }).eq("group_id", gid),
    db
      .from("assignments")
      .select("giver_id, recipient_id, bought_at, received_at, thanks_text, thanks_photo_path")
      .eq("group_id", gid),
    db
      .from("wishlist_items")
      .select("user_id, title, image_url, is_anti, created_at")
      .eq("group_id", gid)
      .order("created_at"),
    db.from("messages").select("id, kind").eq("group_id", gid),
    db.from("elf_questions").select("id, status").eq("group_id", gid),
  ]);

  const assignmentRows = assignments ?? [];
  const profileIds = [...new Set(assignmentRows.flatMap((a) => [a.giver_id as string, a.recipient_id as string]))];
  const { data: profiles } = profileIds.length
    ? await db.from("profiles").select("id, display_name").in("id", profileIds)
    : { data: [] };
  const names = new Map(
    (profiles ?? []).map((p) => [
      p.id as string,
      sanitizeDisplayName(p.display_name as string | null, null, p.id as string),
    ]),
  );

  const wishList = wishes ?? [];
  const messageRows = messages ?? [];
  const elfRows = elfs ?? [];
  const hasElfMirror = messageRows.some((m) => m.kind === "elf");
  // Count every message in chat plus any legacy elf questions created before mirroring was enabled.
  const totalMessages = hasElfMirror
    ? messageRows.length
    : messageRows.length + elfRows.length;

  const pairs = assignmentRows
    .map((a) => {
      const gidRecip = a.recipient_id as string;
      const recipWishes = wishList.filter((w) => w.user_id === gidRecip && !w.is_anti);
      const wishWithImg = wishList.find((w) => w.user_id === gidRecip && Boolean(w.image_url));
      return {
        giver: names.get(a.giver_id as string) || "Участник",
        recipient: names.get(gidRecip) || "Участник",
        gift_title: (recipWishes[0]?.title as string | undefined) ?? null,
        gift_image:
          ((a.thanks_photo_path as string | null) ?? null) ||
          ((wishWithImg?.image_url as string | undefined) ?? null),
        thanks: (a.thanks_text as string | null) ?? null,
      };
    })
    .sort((x, y) => x.giver.localeCompare(y.giver, "ru"));

  return {
    group: {
      name: group.name,
      budget_kzt: group.budget_kzt,
      gift_date: group.gift_date,
      revealed_at: group.revealed_at,
    },
    stats: {
      members: memberCount ?? assignmentRows.length,
      bought: assignmentRows.filter((a) => Boolean(a.bought_at)).length,
      received: assignmentRows.filter((a) => Boolean(a.received_at)).length,
      messages: totalMessages,
      wishes: wishList.filter((w) => !w.is_anti).length,
    },
    pairs,
  };
}
