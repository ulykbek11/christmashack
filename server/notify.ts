import type { SupabaseClient } from "@supabase/supabase-js";
import { buildGroupNameMap } from "../shared/telegram.js";
import { BOT_TEXT, formatMoneyLocale, resolveUserLocale, type Locale } from "./i18n.js";
import { sendTelegramMessage } from "./telegram-api.js";

function preview(body: string): string {
  const clean = body.replace(/\s+/g, " ").trim();
  return clean.length > 80 ? `${clean.slice(0, 79)}…` : clean;
}

export async function resolveGroupNames(
  db: SupabaseClient,
  groupId: string,
  locale: Locale = "ru",
): Promise<Map<string, string>> {
  const { data: members } = await db
    .from("group_members")
    .select("user_id, joined_at")
    .eq("group_id", groupId);
  const memberRows = (members ?? []) as { user_id: string; joined_at: string | null }[];
  if (!memberRows.length) return new Map();

  const { data: profiles } = await db
    .from("profiles")
    .select("id, display_name")
    .in(
      "id",
      memberRows.map((m) => m.user_id),
    );
  const rawNames = new Map((profiles ?? []).map((p) => [p.id as string, p.display_name as string | null]));
  return buildGroupNameMap(
    memberRows.map((m) => ({
      user_id: m.user_id,
      joined_at: m.joined_at,
      display_name: rawNames.get(m.user_id) ?? null,
    })),
    locale,
  );
}

export async function notifyNewMessage(db: SupabaseClient, messageId: string, actorId: string): Promise<boolean> {
  const { data: message } = await db
    .from("messages")
    .select("id, group_id, assignment_id, body, from_giver")
    .eq("id", messageId)
    .maybeSingle();
  if (!message) return false;

  const { data: assignment } = await db
    .from("assignments")
    .select("giver_id, recipient_id")
    .eq("id", message.assignment_id)
    .maybeSingle();
  if (!assignment) return false;
  if (assignment.giver_id !== actorId && assignment.recipient_id !== actorId) return false;

  const otherId = (actorId === assignment.giver_id ? assignment.recipient_id : assignment.giver_id) as string;
  const kind = `msg:${message.id}`;
  const { error } = await db.from("notification_log").insert({
    group_id: message.group_id,
    user_id: otherId,
    kind,
  });
  if (error) return false;

  const { data: secret } = await db.from("profile_secrets").select("telegram_id").eq("user_id", otherId).maybeSingle();
  if (!secret?.telegram_id) return false;

  const locale = await resolveUserLocale(db, otherId);
  const t = BOT_TEXT[locale];
  const { data: group } = await db.from("groups").select("name").eq("id", message.group_id).maybeSingle();
  const groupName = (group?.name as string | null) || "Secret Santa";
  const snippet = preview(message.body as string);

  if (message.from_giver) {
    const sentId = await sendTelegramMessage(secret.telegram_id as string, t.dmNewFromGiver(groupName, snippet));
    return sentId !== null;
  }

  const names = await resolveGroupNames(db, message.group_id as string, locale);
  const recipientName = names.get(assignment.recipient_id as string) || BOT_TEXT[locale].btnOpenApp;
  const sentId = await sendTelegramMessage(
    secret.telegram_id as string,
    t.dmNewFromRecip(recipientName, groupName, snippet),
  );
  return sentId !== null;
}

export async function notifyAssignmentStatus(
  db: SupabaseClient,
  assignmentId: string,
  actorId: string,
  statusKind: "bought" | "received",
): Promise<boolean> {
  const { data: assignment } = await db
    .from("assignments")
    .select("id, group_id, giver_id, recipient_id, bought_at, received_at")
    .eq("id", assignmentId)
    .maybeSingle();
  if (!assignment) return false;

  if (statusKind === "bought" && assignment.giver_id !== actorId) return false;
  if (statusKind === "received" && assignment.recipient_id !== actorId) return false;
  if (statusKind === "bought" && !assignment.bought_at) return false;
  if (statusKind === "received" && !assignment.received_at) return false;

  const targetUserId = (statusKind === "bought" ? assignment.recipient_id : assignment.giver_id) as string;
  const kind = `${statusKind}:${assignment.id}`;
  const { error } = await db.from("notification_log").insert({
    group_id: assignment.group_id,
    user_id: targetUserId,
    kind,
  });
  if (error) return false;

  const { data: secret } = await db.from("profile_secrets").select("telegram_id").eq("user_id", targetUserId).maybeSingle();
  if (!secret?.telegram_id) return false;

  const locale = await resolveUserLocale(db, targetUserId);
  const t = BOT_TEXT[locale];
  const { data: group } = await db.from("groups").select("name").eq("id", assignment.group_id).maybeSingle();
  const groupName = (group?.name as string | null) || "Secret Santa";

  if (statusKind === "bought") {
    const sentId = await sendTelegramMessage(secret.telegram_id as string, t.dmBought(groupName));
    return sentId !== null;
  }

  const names = await resolveGroupNames(db, assignment.group_id as string, locale);
  const recipientName = names.get(assignment.recipient_id as string) || "Участник";
  const sentId = await sendTelegramMessage(secret.telegram_id as string, t.dmReceived(recipientName, groupName));
  return sentId !== null;
}

export async function notifyShipment(
  db: SupabaseClient,
  assignmentId: string,
  actorId: string,
  trackingCode: string | null,
): Promise<boolean> {
  const { data: assignment } = await db
    .from("assignments")
    .select("id, group_id, giver_id, recipient_id, shipped_at")
    .eq("id", assignmentId)
    .maybeSingle();
  if (!assignment || assignment.giver_id !== actorId || !assignment.shipped_at) return false;

  const targetUserId = assignment.recipient_id as string;
  const dedupKey = `shipped:${assignment.id}:${(trackingCode || "sent").slice(0, 40)}`;
  const { error } = await db.from("notification_log").insert({
    group_id: assignment.group_id,
    user_id: targetUserId,
    kind: dedupKey,
  });
  if (error) return false;

  const { data: secret } = await db.from("profile_secrets").select("telegram_id").eq("user_id", targetUserId).maybeSingle();
  if (!secret?.telegram_id) return false;

  const locale = await resolveUserLocale(db, targetUserId);
  const { data: group } = await db.from("groups").select("name").eq("id", assignment.group_id).maybeSingle();
  const groupName = (group?.name as string | null) || "Secret Santa";
  const sentId = await sendTelegramMessage(
    secret.telegram_id as string,
    BOT_TEXT[locale].dmShipped(groupName, trackingCode),
  );
  return sentId !== null;
}

export async function notifyJoinedGroup(db: SupabaseClient, groupId: string, actorId: string): Promise<void> {
  const { data: member } = await db
    .from("group_members")
    .select("user_id")
    .eq("group_id", groupId)
    .eq("user_id", actorId)
    .maybeSingle();
  if (!member) return;

  const { data: group } = await db
    .from("groups")
    .select("id, name, organizer_id")
    .eq("id", groupId)
    .maybeSingle();
  if (!group) return;

  const { error: joinLogErr } = await db.from("notification_log").insert({
    group_id: groupId,
    user_id: actorId,
    kind: `joined:${actorId}`,
  });
  if (joinLogErr) return;

  const { count } = await db
    .from("group_members")
    .select("user_id", { count: "exact", head: true })
    .eq("group_id", groupId);

  const actorLocale = await resolveUserLocale(db, actorId);
  const { data: actorSecret } = await db.from("profile_secrets").select("telegram_id").eq("user_id", actorId).maybeSingle();
  if (actorSecret?.telegram_id) {
    await sendTelegramMessage(
      actorSecret.telegram_id as string,
      BOT_TEXT[actorLocale].dmJoinedSelf(group.name as string),
    );
  }

  if (group.organizer_id && group.organizer_id !== actorId) {
    const orgLocale = await resolveUserLocale(db, group.organizer_id as string);
    const names = await resolveGroupNames(db, groupId, orgLocale);
    const actorName = names.get(actorId) || "Участник";
    const { data: orgSecret } = await db
      .from("profile_secrets")
      .select("telegram_id")
      .eq("user_id", group.organizer_id)
      .maybeSingle();
    if (orgSecret?.telegram_id) {
      await sendTelegramMessage(
        orgSecret.telegram_id as string,
        BOT_TEXT[orgLocale].dmJoinedOrg(actorName, group.name as string, count ?? "—"),
      );
    }
  }
}

export async function notifyDraw(
  db: SupabaseClient,
  group: { id: string; name: string; budget_kzt: number; gift_date: string; telegram_chat_id: string | null; organizer_id?: string },
  pairs: { giver: string; recipient: string }[],
): Promise<void> {
  const giverIds = pairs.map((pair) => pair.giver);
  const [{ data: secrets }, { data: wishes }, { data: profiles }] = await Promise.all([
    db.from("profile_secrets").select("user_id, telegram_id").in("user_id", giverIds),
    db.from("wishlist_items").select("user_id, title, is_anti").eq("group_id", group.id),
    db.from("profiles").select("id, locale").in("id", group.organizer_id ? [...giverIds, group.organizer_id] : giverIds),
  ]);

  const locales = new Map((profiles ?? []).map((p) => [p.id as string, (p.locale as string | null) ?? "ru"]));
  const namesByLocale = new Map<Locale, Map<string, string>>();
  const getNames = async (locale: Locale) => {
    let cached = namesByLocale.get(locale);
    if (!cached) {
      cached = await resolveGroupNames(db, group.id, locale);
      namesByLocale.set(locale, cached);
    }
    return cached;
  };

  const chats = new Map(
    (secrets ?? [])
      .filter((row) => row.telegram_id)
      .map((row) => [row.user_id as string, row.telegram_id as string]),
  );

  for (const pair of pairs) {
    const chatId = chats.get(pair.giver);
    if (!chatId) continue;
    const rawLoc = locales.get(pair.giver);
    const locale: Locale = rawLoc === "kk" || rawLoc === "en" ? rawLoc : "ru";
    const t = BOT_TEXT[locale];
    const names = await getNames(locale);
    const wants = (wishes ?? []).filter((item) => item.user_id === pair.recipient && !item.is_anti).map((item) => `• ${item.title}`);
    const antis = (wishes ?? []).filter((item) => item.user_id === pair.recipient && item.is_anti).map((item) => `• ${item.title}`);
    const lines = [
      t.dmDrawHeader(group.name),
      "",
      t.dmDrawTarget(names.get(pair.recipient) || "..."),
      t.dmDrawBudget(formatMoneyLocale(Number(group.budget_kzt), locale)),
      t.dmDrawDate(group.gift_date),
    ];
    if (wants.length) lines.push("", t.dmDrawWants, ...wants.slice(0, 8));
    if (antis.length) lines.push("", t.dmDrawAntis, ...antis.slice(0, 8));
    lines.push("", t.dmDrawFooter);
    try {
      await sendTelegramMessage(chatId, lines.join("\n"));
    } catch (error) {
      console.error("draw dm failed", error instanceof Error ? error.message : "error");
    }
  }

  if (group.telegram_chat_id) {
    const orgLocRaw = group.organizer_id ? locales.get(group.organizer_id) : "ru";
    const orgLoc: Locale = orgLocRaw === "kk" || orgLocRaw === "en" ? orgLocRaw : "ru";
    await sendTelegramMessage(group.telegram_chat_id, BOT_TEXT[orgLoc].chatDrawDone(group.name));
  }
}
