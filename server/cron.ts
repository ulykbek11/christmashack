import { addDays, todayAlmaty } from "./dates.js";
import { performDraw } from "./draw-service.js";
import { sendTelegramMessage } from "./telegram-api.js";
import { admin } from "./supabase.js";

export async function runCron(): Promise<{ draws: number; reminders: number }> {
  const db = admin();
  let draws = 0;
  let reminders = 0;
  const now = new Date().toISOString();

  const { data: due } = await db
    .from("groups")
    .select("id, organizer_id")
    .eq("status", "gathering")
    .not("draw_at", "is", null)
    .lte("draw_at", now);

  for (const group of due ?? []) {
    try {
      await performDraw(db, group.id as string, group.organizer_id as string);
      draws += 1;
    } catch (error) {
      console.error("cron draw", error instanceof Error ? error.message : "error");
    }
  }

  const today = todayAlmaty();
  const targets = [
    { date: today, kind: "gift_0d", text: "Сегодня день вручения подарков" },
    { date: addDays(today, 1), kind: "gift_1d", text: "Завтра вручение подарков" },
    { date: addDays(today, 3), kind: "gift_3d", text: "До вручения подарков три дня" },
  ];

  for (const target of targets) {
    const { data: groups } = await db.from("groups").select("id, name").eq("gift_date", target.date);
    for (const group of groups ?? []) {
      const { data: members } = await db.from("group_members").select("user_id").eq("group_id", group.id);
      const ids = (members ?? []).map((member) => member.user_id as string);
      if (!ids.length) continue;
      const { data: secrets } = await db.from("profile_secrets").select("user_id, telegram_id").in("user_id", ids);
      for (const secret of secrets ?? []) {
        if (!secret.telegram_id) continue;
        const { error } = await db.from("notification_log").insert({
          group_id: group.id,
          user_id: secret.user_id,
          kind: target.kind,
        });
        if (error) continue;
        await sendTelegramMessage(secret.telegram_id as string, `${target.text} в «${group.name}». Откройте Тайного Санту.`);
        reminders += 1;
      }
    }
  }

  return { draws, reminders };
}
