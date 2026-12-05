import { botToken, botUsername, webAppUrl, telegramMethod } from "./telegram-api.js";
import { httpError } from "./http.js";

export async function setupTelegram(): Promise<{ ok: true; username: string; webhook: string }> {
  if (!botToken()) throw httpError(500, "Нет TELEGRAM_BOT_TOKEN");
  const appUrl = webAppUrl();
  if (!appUrl) throw httpError(500, "Нет WEBAPP_URL");
  const webhook = `${appUrl}/api/bot/webhook`;
  const secret = process.env.TELEGRAM_WEBHOOK_SECRET;

  const hook = await telegramMethod<boolean>("setWebhook", {
    url: webhook,
    allowed_updates: ["message"],
    drop_pending_updates: false,
    ...(secret ? { secret_token: secret } : {}),
  });
  if (hook !== true) throw httpError(500, "Telegram не принял webhook. Проверьте токен и WEBAPP_URL (нужен https).");

  await telegramMethod("setChatMenuButton", {
    menu_button: {
      type: "web_app",
      text: "Санта",
      web_app: { url: appUrl },
    },
  });

  await telegramMethod("setMyCommands", {
    commands: [
      { command: "start", description: "Открыть Тайного Санту" },
      { command: "santa", description: "Начать обмен в этом чате" },
      { command: "draw", description: "Запустить жеребьёвку" },
      { command: "help", description: "Как устроен обмен" },
    ],
  });

  await telegramMethod("setMyDescription", {
    description:
      "Анонимный новогодний обмен подарками. Жеребьёвка на сервере: каждый видит только своего получателя.",
  });
  await telegramMethod("setMyShortDescription", {
    short_description: "Тайный Санта: вишлисты, жеребьёвка и анонимный чат.",
  });

  return { ok: true, username: botUsername(), webhook };
}
