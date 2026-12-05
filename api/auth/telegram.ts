import { telegramDisplayName, verifyTelegramInitData } from "../../shared/telegram";
import { assertMethod, handler, readBody } from "../../server/http";
import { httpError } from "../../server/http";
import { admin } from "../../server/supabase";
import { botToken } from "../../server/telegram-api";

const DOMAIN = "users.secretsanta.invalid";

export default handler(async (req, res) => {
  assertMethod(req, ["POST"]);
  const token = botToken();
  if (!token) throw httpError(500, "Бот ещё не подключён: нет TELEGRAM_BOT_TOKEN");

  const body = readBody<{ initData?: string }>(req);
  const initData = body.initData?.trim();
  if (!initData) throw httpError(400, "Нет данных Telegram");

  const verified = verifyTelegramInitData(initData, token);
  if (!verified) throw httpError(401, "Telegram не подтвердил вход. Закройте мини-приложение и откройте его снова.");

  const db = admin();
  const tgId = String(verified.user.id);
  const email = `tg${tgId}@${DOMAIN}`;
  const name = telegramDisplayName(verified.user);
  const avatar = verified.user.photo_url?.startsWith("https://") ? verified.user.photo_url : null;

  const { data: byTelegram } = await db.from("profile_secrets").select("user_id, email").eq("telegram_id", tgId).maybeSingle();
  let loginEmail = byTelegram?.email || email;

  if (!byTelegram?.user_id) {
    const { data: created, error: createError } = await db.auth.admin.createUser({
      email,
      email_confirm: true,
      user_metadata: {
        display_name: name,
        avatar_url: avatar ?? "",
        telegram_id: tgId,
      },
    });
    if (createError || !created.user) {
      const { data: byEmail } = await db.from("profile_secrets").select("user_id, email").eq("email", email).maybeSingle();
      if (!byEmail?.user_id) throw httpError(400, "Не удалось создать профиль Telegram");
      loginEmail = byEmail.email || email;
      await db.from("profile_secrets").update({ telegram_id: tgId }).eq("user_id", byEmail.user_id);
      if (avatar) await db.from("profiles").update({ avatar_url: avatar }).eq("id", byEmail.user_id);
    } else if (avatar) {
      await db.from("profiles").update({ avatar_url: avatar, display_name: name }).eq("id", created.user.id);
    }
  } else if (avatar) {
    await db.from("profiles").update({ avatar_url: avatar }).eq("id", byTelegram.user_id);
  }

  const { data: link, error: linkError } = await db.auth.admin.generateLink({
    type: "magiclink",
    email: loginEmail,
  });
  const tokenHash = link?.properties?.hashed_token;
  if (linkError || !tokenHash) throw httpError(500, "Не удалось открыть сессию");

  res.status(200).json({ token_hash: tokenHash, start_param: verified.startParam });
});
