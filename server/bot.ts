import { Bot } from "grammy";
import { botToken, botUsername, telegramInviteLink, webAppUrl } from "./telegram-api";

let bot: Bot | null = null;

function appButton(code?: string | null) {
  const base = webAppUrl();
  const label = code ? "Вступить в группу" : "Открыть Тайного Санту";
  if (!base) {
    return { inline_keyboard: [[{ text: label, url: code ? telegramInviteLink(code) : `https://t.me/${botUsername()}` }]] };
  }
  const url = code ? `${base}/join/${code}` : base;
  return { inline_keyboard: [[{ text: label, web_app: { url } }]] };
}

export function getBot(): Bot | null {
  const token = botToken();
  if (!token) return null;
  if (bot) return bot;
  bot = new Bot(token);

  bot.command("start", async (ctx) => {
    const code = typeof ctx.match === "string" ? ctx.match.trim() : "";
    const link = code ? telegramInviteLink(code) : `https://t.me/${botUsername()}`;
    const lines = [
      "Тайный Санта на связи.",
      "",
      "Создайте группу, пригласите людей ссылкой и запустите жеребьёвку. Каждый увидит только своего получателя — организатор чужие пары не видит.",
    ];
    if (code) lines.push("", `Код приглашения: ${code}`, link);
    lines.push("", "Нажмите кнопку ниже. После /start я смогу присылать личные уведомления.");
    await ctx.reply(lines.join("\n"), { reply_markup: appButton(code || null) });
  });

  bot.command("help", async (ctx) => {
    await ctx.reply(
      [
        "Как проходит обмен:",
        "1. Организатор создаёт группу в приложении.",
        "2. Остальные вступают по ссылке.",
        "3. Каждый заполняет вишлист и поле «не дарить».",
        "4. Организатор отмечает пары, которые не должны дарить друг другу, и запускает жеребьёвку.",
        "5. Вы видите только своего получателя и пишете ему анонимно.",
        "",
        "Команды: /start — открыть приложение.",
      ].join("\n"),
      { reply_markup: appButton(null) },
    );
  });

  bot.catch((error) => {
    console.error("bot", error.message);
  });

  return bot;
}
