import { normalizeLocale, type Locale } from "../shared/i18n.js";
import type { TelegramWebAppUser } from "../shared/telegram.js";
import { isMeaningfulName, telegramDisplayName } from "../shared/telegram.js";
import { httpError } from "./http.js";
import { admin } from "./supabase.js";

const DOMAIN = "users.secretsanta.invalid";

export async function ensureTelegramUser(
  user: TelegramWebAppUser,
): Promise<{ userId: string; email: string; locale: Locale }> {
  const db = admin();
  const tgId = String(user.id);
  const email = `tg${tgId}@${DOMAIN}`;
  const name = telegramDisplayName(user);
  const avatar = user.photo_url?.startsWith("https://") ? user.photo_url : null;
  const tgLocale = normalizeLocale(user.language_code);

  const { data: byTelegram } = await db.from("profile_secrets").select("user_id, email").eq("telegram_id", tgId).maybeSingle();
  if (byTelegram?.user_id) {
    const { data: existingProfile } = await db
      .from("profiles")
      .select("display_name, locale")
      .eq("id", byTelegram.user_id)
      .maybeSingle();
    const patch: Record<string, string> = {};
    if (avatar) patch.avatar_url = avatar;
    if (!isMeaningfulName(existingProfile?.display_name as string | null)) {
      patch.display_name = name;
    }
    const existingLocale = existingProfile?.locale as string | null | undefined;
    if (!existingLocale) {
      patch.locale = tgLocale;
    }
    if (Object.keys(patch).length > 0) {
      await db.from("profiles").update(patch).eq("id", byTelegram.user_id);
    }
    return {
      userId: byTelegram.user_id as string,
      email: (byTelegram.email as string) || email,
      locale: normalizeLocale(existingLocale || tgLocale),
    };
  }

  const { data: created, error } = await db.auth.admin.createUser({
    email,
    email_confirm: true,
    user_metadata: {
      display_name: name,
      avatar_url: avatar ?? "",
      telegram_id: tgId,
      locale: tgLocale,
    },
  });

  if (created?.user) {
    await db
      .from("profiles")
      .update({ display_name: name, locale: tgLocale, ...(avatar ? { avatar_url: avatar } : {}) })
      .eq("id", created.user.id);
    return { userId: created.user.id, email, locale: tgLocale };
  }

  const { data: byEmail } = await db.from("profile_secrets").select("user_id, email").eq("email", email).maybeSingle();
  if (!byEmail?.user_id) throw httpError(400, error?.message || "Не удалось создать профиль Telegram");
  await db.from("profile_secrets").update({ telegram_id: tgId }).eq("user_id", byEmail.user_id);
  const { data: fallbackProfile } = await db
    .from("profiles")
    .select("locale")
    .eq("id", byEmail.user_id)
    .maybeSingle();
  return {
    userId: byEmail.user_id as string,
    email: (byEmail.email as string) || email,
    locale: normalizeLocale((fallbackProfile?.locale as string | null) || tgLocale),
  };
}
