import type { TelegramWebAppUser } from "../shared/telegram.js";
import { telegramDisplayName } from "../shared/telegram.js";
import { httpError } from "./http.js";
import { admin } from "./supabase.js";

const DOMAIN = "users.secretsanta.invalid";

export async function ensureTelegramUser(user: TelegramWebAppUser): Promise<{ userId: string; email: string }> {
  const db = admin();
  const tgId = String(user.id);
  const email = `tg${tgId}@${DOMAIN}`;
  const name = telegramDisplayName(user);
  const avatar = user.photo_url?.startsWith("https://") ? user.photo_url : null;

  const { data: byTelegram } = await db.from("profile_secrets").select("user_id, email").eq("telegram_id", tgId).maybeSingle();
  if (byTelegram?.user_id) {
    if (avatar) await db.from("profiles").update({ avatar_url: avatar }).eq("id", byTelegram.user_id);
    return { userId: byTelegram.user_id as string, email: (byTelegram.email as string) || email };
  }

  const { data: created, error } = await db.auth.admin.createUser({
    email,
    email_confirm: true,
    user_metadata: { display_name: name, avatar_url: avatar ?? "", telegram_id: tgId },
  });

  if (created?.user) {
    await db.from("profiles").update({ display_name: name, ...(avatar ? { avatar_url: avatar } : {}) }).eq("id", created.user.id);
    return { userId: created.user.id, email };
  }

  const { data: byEmail } = await db.from("profile_secrets").select("user_id, email").eq("email", email).maybeSingle();
  if (!byEmail?.user_id) throw httpError(400, error?.message || "Не удалось создать профиль Telegram");
  await db.from("profile_secrets").update({ telegram_id: tgId }).eq("user_id", byEmail.user_id);
  return { userId: byEmail.user_id as string, email: (byEmail.email as string) || email };
}
