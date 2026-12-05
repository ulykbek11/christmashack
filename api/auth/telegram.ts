import { verifyTelegramInitData } from "../../shared/telegram.js";
import { assertMethod, handler, httpError, readBody } from "../../server/http.js";
import { admin } from "../../server/supabase.js";
import { botToken } from "../../server/telegram-api.js";
import { ensureTelegramUser } from "../../server/telegram-user.js";

export default handler(async (req, res) => {
  assertMethod(req, ["POST"]);
  const token = botToken();
  if (!token) throw httpError(500, "Бот ещё не подключён: нет TELEGRAM_BOT_TOKEN");

  const body = readBody<{ initData?: string }>(req);
  const initData = body.initData?.trim();
  if (!initData) throw httpError(400, "Нет данных Telegram");

  const verified = verifyTelegramInitData(initData, token);
  if (!verified) throw httpError(401, "Telegram не подтвердил вход. Закройте мини-приложение и откройте его снова.");

  const account = await ensureTelegramUser(verified.user);
  const { data: link, error } = await admin().auth.admin.generateLink({
    type: "magiclink",
    email: account.email,
  });
  const tokenHash = link?.properties?.hashed_token;
  if (error || !tokenHash) throw httpError(500, "Не удалось открыть сессию");

  res.status(200).json({ token_hash: tokenHash, start_param: verified.startParam });
});
