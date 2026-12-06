import { randomBytes } from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
import { canonicalDrawInput, drawResponseForActor, drawSecretSanta, seededRng } from "../shared/draw.js";
import { sanitizeDisplayName } from "../shared/telegram.js";
import { todayAlmaty } from "./dates.js";
import { httpError } from "./http.js";
import { resolveUserLocale, type Locale } from "./i18n.js";
import {
  notifyAssignmentStatus,
  notifyDraw,
  notifyJoinedGroup,
  notifyNewMessage,
  resolveGroupNames,
} from "./notify.js";
import { resolveGiftPhotoUrl } from "./storage.js";
import { createHash } from "node:crypto";

type GroupRow = {
  id: string;
  name: string;
  budget_kzt: number;
  gift_date: string;
  revealed_at: string | null;
  early_reveal: boolean;
  organizer_id: string;
  status: string;
  telegram_chat_id: string | null;
  share_token: string | null;
  is_demo: boolean;
  fair_commit: string | null;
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
  group: {
    name: string;
    budget_kzt: number;
    gift_date: string;
    revealed_at: string | null;
    early_reveal: boolean;
  };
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

async function readFairCommitment(
  db: SupabaseClient,
  groupId: string,
  includeSeed: boolean,
  createIfMissingPreDraw = false,
): Promise<{ commitmentHash: string; seed: string | null }> {
  const { data: fairness } = await db
    .from("group_fairness")
    .select("fair_commit, fair_seed")
    .eq("group_id", groupId)
    .maybeSingle();

  if (fairness?.fair_commit) {
    return {
      commitmentHash: fairness.fair_commit as string,
      seed: includeSeed ? (fairness.fair_seed as string) : null,
    };
  }

  const { data: group } = await db
    .from("groups")
    .select("fair_commit, status")
    .eq("id", groupId)
    .maybeSingle();

  if (group?.fair_commit && !includeSeed && !createIfMissingPreDraw) {
    return { commitmentHash: group.fair_commit as string, seed: null };
  }

  if (createIfMissingPreDraw || group?.status === "gathering") {
    const seed = randomBytes(16).toString("hex");
    const commitmentHash = sha256Hex(seed);
    await db
      .from("group_fairness")
      .upsert({ group_id: groupId, fair_seed: seed, fair_commit: commitmentHash }, { onConflict: "group_id" });
    await db.from("groups").update({ fair_commit: commitmentHash }).eq("id", groupId);
    return { commitmentHash, seed: includeSeed ? seed : null };
  }

  throw httpError(500, "Отсутствует seed жеребьёвки");
}

async function actorRecipient(
  db: SupabaseClient,
  groupId: string,
  actorId: string,
  locale: Locale,
): Promise<DrawPayload["recipient"]> {
  const { data: assignment } = await db
    .from("assignments")
    .select("recipient_id")
    .eq("group_id", groupId)
    .eq("giver_id", actorId)
    .maybeSingle();
  if (!assignment?.recipient_id) return null;

  const [names, profileRes] = await Promise.all([
    resolveGroupNames(db, groupId, locale),
    db.from("profiles").select("id, display_name, avatar_url").eq("id", assignment.recipient_id).maybeSingle(),
  ]);

  return {
    id: assignment.recipient_id as string,
    display_name:
      names.get(assignment.recipient_id as string) ||
      sanitizeDisplayName(profileRes.data?.display_name as string | null, null, assignment.recipient_id as string, locale),
    avatar_url: (profileRes.data?.avatar_url as string | null) ?? null,
  };
}

async function seals(db: SupabaseClient, groupId: string, status: string, locale: Locale): Promise<ExclusionSeal[]> {
  const { data: exclusions } = await db.from("exclusions").select("user_a, user_b").eq("group_id", groupId);
  const rows = exclusions ?? [];
  if (!rows.length) return [];
  const names = await resolveGroupNames(db, groupId, locale);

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

  const actorLocale = await resolveUserLocale(db, actorId);
  const fair = await readFairCommitment(db, groupId, true, row.status === "gathering");

  if (row.status !== "gathering") {
    return {
      ok: true,
      already: true,
      commitmentHash: fair.commitmentHash,
      recipient: await actorRecipient(db, groupId, actorId, actorLocale),
      exclusions: await seals(db, groupId, row.status, actorLocale),
    };
  }

  if (!fair.seed) throw httpError(500, "Не удалось получить seed для жеребьёвки");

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
  const result = drawSecretSanta(canonical.participants, canonical.exclusions, seededRng(fair.seed));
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
        commitmentHash: fair.commitmentHash,
        recipient: await actorRecipient(db, groupId, actorId, actorLocale),
        exclusions: await seals(db, groupId, "drawn", actorLocale),
      };
    }
    console.error("apply_draw", applyError.message);
    throw httpError(409, "Не удалось сохранить жеребьёвку. Обновите страницу и попробуйте ещё раз.");
  }

  const groupNames = await resolveGroupNames(db, groupId, actorLocale);
  const names: Record<string, string> = Object.fromEntries(groupNames.entries());
  const { data: profiles } = await db
    .from("profiles")
    .select("id, avatar_url")
    .in(
      "id",
      result.pairs.flatMap((pair) => [pair.giver, pair.recipient]),
    );
  const avatars = new Map((profiles ?? []).map((profile) => [profile.id as string, (profile.avatar_url as string | null) ?? null]));
  const mine = drawResponseForActor(actorId, result.pairs, names);

  try {
    await notifyDraw(db, row, result.pairs);
  } catch (notifyError) {
    console.error("notify draw", notifyError instanceof Error ? notifyError.message : "error");
  }

  return {
    ok: true,
    already: false,
    commitmentHash: fair.commitmentHash,
    recipient: mine.recipient
      ? { ...mine.recipient, avatar_url: avatars.get(mine.recipient.id) ?? null }
      : null,
    exclusions: (exclusions ?? []).map((item) => ({
      a: names[item.user_a as string] || "Участник",
      b: names[item.user_b as string] || "Участник",
      respected: !result.pairs.some(
        (pair) =>
          (pair.giver === item.user_a && pair.recipient === item.user_b) ||
          (pair.giver === item.user_b && pair.recipient === item.user_a),
      ),
    })),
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

  const { data: group } = await db.from("groups").select("status, fair_commit").eq("id", groupId).maybeSingle();
  if (!group) throw httpError(404, "Группа не найдена");

  const isRevealed = group.status === "revealed";
  const fair = await readFairCommitment(db, groupId, isRevealed, group.status === "gathering");

  if (!isRevealed) {
    return {
      ok: true,
      commitmentHash: fair.commitmentHash,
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
    commitmentHash: fair.commitmentHash,
    seed: fair.seed,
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
  const signedPhoto = await resolveGiftPhotoUrl(db, (data?.thanks_photo_path as string | null) ?? null);
  return {
    thanksText: (data?.thanks_text as string | null) ?? "",
    thanksPhoto: signedPhoto,
  };
}

export async function revealGroup(
  db: SupabaseClient,
  groupId: string,
  actorId: string,
  early = false,
): Promise<{ ok: true; early_reveal: boolean }> {
  const { data: group } = await db
    .from("groups")
    .select("id, organizer_id, status, gift_date, revealed_at, early_reveal, is_demo")
    .eq("id", groupId)
    .maybeSingle();
  if (!group) throw httpError(404, "Группа не найдена");
  if (group.organizer_id !== actorId) throw httpError(403, "Раскрытие запускает организатор");
  if (group.status === "gathering") throw httpError(400, "Сначала проведите жеребьёвку");

  if (group.status === "revealed") {
    return { ok: true, early_reveal: Boolean(group.early_reveal) };
  }

  const isBeforeGiftDate = todayAlmaty() < (group.gift_date as string);
  if (isBeforeGiftDate && !early && !group.is_demo) {
    throw httpError(409, "День вручения ещё не наступил. Подтвердите досрочное раскрытие.");
  }

  const now = new Date().toISOString();
  const { error } = await db
    .from("groups")
    .update({
      status: "revealed",
      revealed_at: (group.revealed_at as string | null) || now,
      early_reveal: isBeforeGiftDate,
    })
    .eq("id", groupId);
  if (error) throw httpError(500, "Не удалось раскрыть пары");

  await db
    .from("group_fairness")
    .update({ revealed_at: now })
    .eq("group_id", groupId);

  return { ok: true, early_reveal: isBeforeGiftDate };
}

export const revealGroupEarly = revealGroup;

export async function sendChatMessageServer(
  db: SupabaseClient,
  actorId: string,
  assignmentId: string,
  body: string,
): Promise<{
  id: string;
  body: string;
  created_at: string;
  from_giver: boolean;
  kind: string;
  notified: boolean;
}> {
  const clean = body.trim();
  if (clean.length < 1 || clean.length > 1000) {
    throw httpError(400, "Сообщение должно быть от 1 до 1000 символов");
  }

  const { data: assignment } = await db
    .from("assignments")
    .select("id, group_id, giver_id, recipient_id")
    .eq("id", assignmentId)
    .maybeSingle();
  if (!assignment) throw httpError(404, "Чат не найден");
  if (assignment.giver_id !== actorId && assignment.recipient_id !== actorId) {
    throw httpError(403, "Нет доступа к этому чату");
  }

  const fromGiver = assignment.giver_id === actorId;
  const { data: inserted, error } = await db
    .from("messages")
    .insert({
      group_id: assignment.group_id,
      assignment_id: assignment.id,
      body: clean,
      from_giver: fromGiver,
      kind: "chat",
    })
    .select("id, body, created_at, from_giver, kind")
    .single();
  if (error || !inserted) throw httpError(500, "Не удалось отправить сообщение");

  let notified = false;
  try {
    notified = await notifyNewMessage(db, inserted.id as string, actorId);
  } catch (notifyErr) {
    console.error("chat notify error", notifyErr instanceof Error ? notifyErr.message : "error");
  }

  return {
    id: inserted.id as string,
    body: inserted.body as string,
    created_at: inserted.created_at as string,
    from_giver: Boolean(inserted.from_giver),
    kind: inserted.kind as string,
    notified,
  };
}

export async function setAssignmentStatusServer(
  db: SupabaseClient,
  actorId: string,
  assignmentId: string,
  statusKind: "bought" | "received",
  value: boolean,
  thanksText?: string,
): Promise<{ ok: true }> {
  const { data: assignment } = await db
    .from("assignments")
    .select("id, giver_id, recipient_id, bought_at, received_at")
    .eq("id", assignmentId)
    .maybeSingle();
  if (!assignment) throw httpError(404, "Пара не найдена");

  if (statusKind === "bought") {
    if (assignment.giver_id !== actorId) throw httpError(403, "Отметить покупку может только даритель");
    const nextBought = value ? (assignment.bought_at as string | null) || new Date().toISOString() : null;
    const { error } = await db.from("assignments").update({ bought_at: nextBought }).eq("id", assignmentId);
    if (error) throw httpError(500, "Не удалось обновить статус");
    if (value) {
      await notifyAssignmentStatus(db, assignmentId, actorId, "bought").catch((err) => {
        console.error("bought notify", err instanceof Error ? err.message : "error");
      });
    }
    return { ok: true };
  }

  if (assignment.recipient_id !== actorId) throw httpError(403, "Отметить получение может только получатель");
  const nextReceived = value ? (assignment.received_at as string | null) || new Date().toISOString() : null;
  const cleanThanks = typeof thanksText === "string" ? thanksText.trim().slice(0, 500) : undefined;
  const patch: { received_at: string | null; thanks_text?: string | null } = { received_at: nextReceived };
  if (value && cleanThanks) patch.thanks_text = cleanThanks;
  const { error } = await db.from("assignments").update(patch).eq("id", assignmentId);
  if (error) throw httpError(500, "Не удалось обновить статус");
  if (value) {
    await notifyAssignmentStatus(db, assignmentId, actorId, "received").catch((err) => {
      console.error("received notify", err instanceof Error ? err.message : "error");
    });
  }
  return { ok: true };
}

export async function createGroupServer(
  db: SupabaseClient,
  actorId: string,
  input: {
    name?: string;
    budgetKzt?: number;
    drawAt?: string | null;
    giftDate?: string;
    wishlistDeadline?: string | null;
  },
): Promise<{ ok: true; groupId: string }> {
  const name = (input.name ?? "").trim();
  if (name.length < 2 || name.length > 80) {
    throw httpError(400, "Дайте группе название от 2 символов");
  }
  const budgetKzt = Math.round(Number(input.budgetKzt ?? 0));
  if (!Number.isInteger(budgetKzt) || budgetKzt < 100 || budgetKzt > 100_000_000) {
    throw httpError(400, "Укажите бюджет от 100 ₸");
  }
  const giftDate = (input.giftDate ?? "").trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(giftDate)) {
    throw httpError(400, "Укажите дату вручения подарков");
  }

  const rawDrawAt = typeof input.drawAt === "string" ? input.drawAt.trim() : null;
  const drawAt = rawDrawAt ? rawDrawAt : null;
  if (drawAt) {
    const drawDay = drawAt.slice(0, 10);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(drawDay) || Number.isNaN(Date.parse(drawAt))) {
      throw httpError(400, "Неверная дата автожеребьёвки");
    }
    if (drawDay > giftDate) {
      throw httpError(400, "Жеребьёвка не может быть позже даты вручения");
    }
  }

  const rawDeadline = typeof input.wishlistDeadline === "string" ? input.wishlistDeadline.trim() : null;
  const wishlistDeadline = rawDeadline && /^\d{4}-\d{2}-\d{2}$/.test(rawDeadline) ? rawDeadline : null;
  if (wishlistDeadline && wishlistDeadline > giftDate) {
    throw httpError(400, "Дедлайн вишлиста не позже даты вручения");
  }

  const { data: created, error } = await db
    .from("groups")
    .insert({
      name,
      budget_kzt: budgetKzt,
      draw_at: drawAt,
      gift_date: giftDate,
      wishlist_deadline: wishlistDeadline,
      organizer_id: actorId,
      is_demo: false,
      invite_code: null,
    })
    .select("id")
    .single();
  if (error || !created?.id) {
    throw httpError(500, error?.message || "Не удалось создать группу");
  }

  return { ok: true, groupId: created.id as string };
}

export async function joinGroupServer(db: SupabaseClient, actorId: string, rawCode: string): Promise<{ groupId: string }> {
  const clean = rawCode.trim().toUpperCase();
  if (clean.length < 4) throw httpError(400, "Введите код приглашения");

  const { data: group } = await db.from("groups").select("id, status").eq("invite_code", clean).maybeSingle();
  if (!group) throw httpError(404, "Приглашение не найдено");
  if (group.status !== "gathering") throw httpError(409, "Жеребьёвка уже прошла, вступить нельзя");

  const { error } = await db
    .from("group_members")
    .upsert({ group_id: group.id, user_id: actorId, is_organizer: false }, { onConflict: "group_id,user_id", ignoreDuplicates: true });
  if (error) throw httpError(500, "Не удалось вступить в группу");

  await notifyJoinedGroup(db, group.id as string, actorId).catch((err) => {
    console.error("joined notify", err instanceof Error ? err.message : "error");
  });
  return { groupId: group.id as string };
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
      .select("id, name, budget_kzt, gift_date, revealed_at, early_reveal, organizer_id, status, telegram_chat_id, share_token, is_demo, fair_commit")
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
      .select("id, name, budget_kzt, gift_date, revealed_at, early_reveal, organizer_id, status, telegram_chat_id, share_token, is_demo, fair_commit")
      .eq("id", opts.groupId)
      .maybeSingle();
    group = (data as GroupRow | null) ?? null;
  }

  if (!group) throw httpError(404, "История не найдена");
  if (group.status !== "revealed") throw httpError(403, "История откроется после раскрытия пар");

  const gid = group.id;
  const actorLocale: Locale = opts.actorId ? await resolveUserLocale(db, opts.actorId) : "ru";

  const [{ count: memberCount }, { data: assignments }, { data: wishes }, { data: messages }, { data: elfs }, names] =
    await Promise.all([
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
      resolveGroupNames(db, gid, actorLocale),
    ]);

  const assignmentRows = assignments ?? [];
  const wishList = wishes ?? [];
  const messageRows = messages ?? [];
  const elfRows = elfs ?? [];
  const hasElfMirror = messageRows.some((m) => m.kind === "elf");
  const totalMessages = hasElfMirror ? messageRows.length : messageRows.length + elfRows.length;

  const pairs = await Promise.all(
    assignmentRows.map(async (a) => {
      const gidRecip = a.recipient_id as string;
      const recipWishes = wishList.filter((w) => w.user_id === gidRecip && !w.is_anti);
      const wishWithImg = wishList.find((w) => w.user_id === gidRecip && Boolean(w.image_url));
      const signedPhoto = await resolveGiftPhotoUrl(db, (a.thanks_photo_path as string | null) ?? null);
      return {
        giver: names.get(a.giver_id as string) || "Участник",
        recipient: names.get(gidRecip) || "Участник",
        gift_title: (recipWishes[0]?.title as string | undefined) ?? null,
        gift_image: signedPhoto || ((wishWithImg?.image_url as string | undefined) ?? null),
        thanks: (a.thanks_text as string | null) ?? null,
      };
    }),
  );

  pairs.sort((x, y) => x.giver.localeCompare(y.giver, "ru"));

  return {
    group: {
      name: group.name,
      budget_kzt: group.budget_kzt,
      gift_date: group.gift_date,
      revealed_at: group.revealed_at,
      early_reveal: Boolean(group.early_reveal),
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
