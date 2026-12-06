import { addDays, todayAlmaty } from "./dates.js";
import { performDraw } from "./draw-service.js";
import { HttpError } from "./http.js";
import { BOT_TEXT, resolveUserLocale } from "./i18n.js";
import { admin } from "./supabase.js";
import { sendTelegramMessage } from "./telegram-api.js";

export async function runCron(): Promise<{ draws: number; reminders: number }> {
  const db = admin();
  let draws = 0;
  let reminders = 0;
  const now = new Date().toISOString();

  const { data: due } = await db
    .from("groups")
    .select("id, name, organizer_id")
    .eq("status", "gathering")
    .not("draw_at", "is", null)
    .lte("draw_at", now);

  for (const group of due ?? []) {
    try {
      await performDraw(db, group.id as string, group.organizer_id as string);
      draws += 1;
    } catch (error) {
      const reason = error instanceof HttpError ? error.message : "не удалось провести жеребьёвку";
      console.error("cron draw", reason);
      const { error: logErr } = await db.from("notification_log").insert({
        group_id: group.id,
        user_id: group.organizer_id,
        kind: `draw_failed:${todayAlmaty()}`,
      });
      if (!logErr) {
        const orgLocale = await resolveUserLocale(db, group.organizer_id as string);
        const { data: orgSecret } = await db
          .from("profile_secrets")
          .select("telegram_id")
          .eq("user_id", group.organizer_id)
          .maybeSingle();
        if (orgSecret?.telegram_id) {
          await sendTelegramMessage(
            orgSecret.telegram_id as string,
            BOT_TEXT[orgLocale].cronDrawFailed(group.name as string, reason),
          );
        }
      }
    }
  }

  const today = todayAlmaty();
  const targets = [
    { date: today, kind: "gift_0d", key: "cronGift0d" as const },
    { date: addDays(today, 1), kind: "gift_1d", key: "cronGift1d" as const },
    { date: addDays(today, 3), kind: "gift_3d", key: "cronGift3d" as const },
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
        const locale = await resolveUserLocale(db, secret.user_id as string);
        const t = BOT_TEXT[locale];
        await sendTelegramMessage(secret.telegram_id as string, t.cronReminder(t[target.key], group.name as string));
        reminders += 1;
      }
    }
  }

  return { draws, reminders };
}
