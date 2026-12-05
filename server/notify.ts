import type { SupabaseClient } from "@supabase/supabase-js";
import { sendTelegramMessage } from "./telegram-api.js";

function preview(body: string): string {
  const clean = body.replace(/\s+/g, " ").trim();
  return clean.length > 80 ? `${clean.slice(0, 79)}…` : clean;
}

export async function notifyNewMessage(db: SupabaseClient, messageId: string, actorId: string): Promise<void> {
  const { data: message } = await db.from("messages").select("id, group_id, assignment_id, body, from_giver").eq("id", messageId).maybeSingle();
  if (!message) return;

  const { data: assignment } = await db
    .from("assignments")
    .select("giver_id, recipient_id")
    .eq("id", message.assignment_id)
    .maybeSingle();
  if (!assignment) return;
  if (assignment.giver_id !== actorId && assignment.recipient_id !== actorId) return;

  const otherId = actorId === assignment.giver_id ? assignment.recipient_id : assignment.giver_id;
  const kind = `msg:${message.id}`;
  const { error } = await db.from("notification_log").insert({
    group_id: message.group_id,
    user_id: otherId,
    kind,
  });
  if (error) return;

  const { data: secret } = await db.from("profile_secrets").select("telegram_id").eq("user_id", otherId).maybeSingle();
  if (!secret?.telegram_id) return;

  const { data: group } = await db.from("groups").select("name").eq("id", message.group_id).maybeSingle();
  const groupName = group?.name || "группе";
  const snippet = preview(message.body);

  if (message.from_giver) {
    await sendTelegramMessage(
      secret.telegram_id,
      `Тайный Санта написал вам в «${groupName}».\n\n«${snippet}»\n\nИмя по-прежнему скрыто. Откройте приложение.`,
    );
    return;
  }

  const { data: recipient } = await db.from("profiles").select("display_name").eq("id", assignment.recipient_id).maybeSingle();
  await sendTelegramMessage(
    secret.telegram_id,
    `${recipient?.display_name || "Получатель"} написал вам в «${groupName}».\n\n«${snippet}»`,
  );
}

export async function notifyDraw(
  db: SupabaseClient,
  group: { id: string; name: string; budget_kzt: number; gift_date: string; telegram_chat_id: string | null },
  pairs: { giver: string; recipient: string }[],
): Promise<void> {
  const recipientIds = pairs.map((pair) => pair.recipient);
  const giverIds = pairs.map((pair) => pair.giver);
  const { data: profiles } = await db.from("profiles").select("id, display_name").in("id", [...recipientIds, ...giverIds]);
  const { data: secrets } = await db.from("profile_secrets").select("user_id, telegram_id").in("user_id", giverIds);
  const { data: wishes } = await db.from("wishlist_items").select("user_id, title, is_anti").eq("group_id", group.id);

  const names = new Map((profiles ?? []).map((row) => [row.id as string, row.display_name as string]));
  const chats = new Map(
    (secrets ?? [])
      .filter((row) => row.telegram_id)
      .map((row) => [row.user_id as string, row.telegram_id as string]),
  );

  for (const pair of pairs) {
    const chatId = chats.get(pair.giver);
    if (!chatId) continue;
    const wants = (wishes ?? []).filter((item) => item.user_id === pair.recipient && !item.is_anti).map((item) => `• ${item.title}`);
    const antis = (wishes ?? []).filter((item) => item.user_id === pair.recipient && item.is_anti).map((item) => `• ${item.title}`);
    const lines = [
      `Жеребьёвка в «${group.name}» состоялась.`,
      "",
      `Вы дарите: ${names.get(pair.recipient) || "участнику"}`,
      `Бюджет: ${Number(group.budget_kzt).toLocaleString("ru-RU")} ₸`,
      `Вручение: ${group.gift_date}`,
    ];
    if (wants.length) lines.push("", "Хочет:", ...wants.slice(0, 8));
    if (antis.length) lines.push("", "Не дарить:", ...antis.slice(0, 8));
    lines.push("", "Пары в общий чат не отправляются. Откройте приложение — там вишлист и анонимная переписка.");
    try {
      await sendTelegramMessage(chatId, lines.join("\n"));
    } catch (error) {
      console.error("draw dm failed", error instanceof Error ? error.message : "error");
    }
  }

  if (group.telegram_chat_id) {
    await sendTelegramMessage(
      group.telegram_chat_id,
      `Жеребьёвка в «${group.name}» состоялась.\n\nКаждый получил своего получателя в личке с ботом. В этом чате пары не публикуются.\n\nЕсли бот не написал — откройте его и нажмите /start, затем зайдите в приложение.`,
    );
  }
}
