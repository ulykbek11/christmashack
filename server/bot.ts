import { Bot } from "grammy";
import { defaultGiftDate, todayAlmaty } from "./dates.js";
import { performDraw } from "./draw-service.js";
import { answerElfByReply } from "./elf.js";
import { HttpError } from "./http.js";
import { admin } from "./supabase.js";
import { botToken, botUsername, telegramInviteLink, webAppUrl } from "./telegram-api.js";
import { ensureTelegramUser } from "./telegram-user.js";

let bot: Bot | null = null;

function appButton(code?: string | null, allowWebApp = true) {
  const base = webAppUrl();
  const label = code ? "Вступить в группу" : "Открыть Тайного Санту";
  if (!base || !allowWebApp) {
    return {
      inline_keyboard: [
        [
          {
            text: label,
            url: code ? telegramInviteLink(code) : `https://t.me/${botUsername()}?startapp`,
          },
        ],
      ],
    };
  }
  const url = code ? `${base}/join/${code}` : base;
  return { inline_keyboard: [[{ text: label, web_app: { url } }]] };
}

function isGroup(type: string): boolean {
  return type === "group" || type === "supergroup";
}

export function getBot(): Bot | null {
  const token = botToken();
  if (!token) return null;
  if (bot) return bot;
  bot = new Bot(token);

  bot.command("start", async (ctx) => {
    const code = typeof ctx.match === "string" ? ctx.match.trim() : "";
    const allowWebApp = !isGroup(ctx.chat.type);
    const lines = [
      "Тайный Санта на связи.",
      "",
      "Создайте группу, пригласите людей ссылкой и запустите жеребьёвку. Каждый увидит только своего получателя.",
    ];
    if (code) lines.push("", `Код приглашения: ${code}`, telegramInviteLink(code));
    lines.push("", "После /start я смогу присылать личные уведомления.");
    await ctx.reply(lines.join("\n"), { reply_markup: appButton(code || null, allowWebApp) });
  });

  bot.command("help", async (ctx) => {
    const allowWebApp = !isGroup(ctx.chat.type);
    await ctx.reply(
      [
        "В личке — кнопка открывает приложение.",
        "В групповом чате:",
        "/santa — создать обмен (или /santa КОД, чтобы привязать уже созданную группу)",
        "/draw — жеребьёвка. Пары уйдут в личку, в чат не попадут.",
        "",
        "Исключения задаются в приложении до жеребьёвки.",
      ].join("\n"),
      { reply_markup: appButton(null, allowWebApp) },
    );
  });

  bot.command("santa", async (ctx) => {
    if (!isGroup(ctx.chat.type) || !ctx.from) {
      await ctx.reply("Добавьте бота в групповой чат и отправьте /santa там.");
      return;
    }
    try {
      const db = admin();
      const account = await ensureTelegramUser({
        id: ctx.from.id,
        first_name: ctx.from.first_name,
        last_name: ctx.from.last_name,
        username: ctx.from.username,
      });

      const argCode = typeof ctx.match === "string" ? ctx.match.trim().toUpperCase() : "";
      if (argCode.length >= 4) {
        const { data: byCode } = await db
          .from("groups")
          .select("id, name, invite_code, budget_kzt, organizer_id, status")
          .eq("invite_code", argCode)
          .maybeSingle();
        if (!byCode) {
          await ctx.reply(`Группа с кодом ${argCode} не найдена.`);
          return;
        }
        if (byCode.organizer_id !== account.userId) {
          await ctx.reply("Привязать группу к чату может только её организатор.");
          return;
        }
        await db.from("groups").update({ telegram_chat_id: String(ctx.chat.id) }).eq("id", byCode.id);
        const link = telegramInviteLink(byCode.invite_code as string);
        await ctx.reply(
          `Группа «${byCode.name}» привязана к этому чату.\nКод: ${byCode.invite_code}\n\nНажмите «Вступить», чтобы присоединиться, а для запуска напишите /draw.`,
          { reply_markup: { inline_keyboard: [[{ text: "Вступить", url: link }]] } },
        );
        return;
      }

      const { data: existing } = await db
        .from("groups")
        .select("id, name, invite_code, budget_kzt, status")
        .eq("telegram_chat_id", String(ctx.chat.id))
        .eq("status", "gathering")
        .order("created_at", { ascending: false })
        .limit(1)
        .maybeSingle();

      if (existing) {
        const link = telegramInviteLink(existing.invite_code as string);
        await ctx.reply(
          `В этом чате уже идёт набор в группу «${existing.name}».\nКод: ${existing.invite_code}\n\nНажмите «Вступить» ниже. Когда соберутся от 2 человек, организатор может написать /draw.`,
          { reply_markup: { inline_keyboard: [[{ text: "Вступить", url: link }]] } },
        );
        return;
      }

      const title = "title" in ctx.chat && ctx.chat.title ? `Санта · ${ctx.chat.title}` : "Санта из чата";
      const tomorrow = new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString();
      const { data: group, error } = await db
        .from("groups")
        .insert({
          name: title.slice(0, 80),
          budget_kzt: 10000,
          draw_at: tomorrow,
          gift_date: defaultGiftDate(),
          wishlist_deadline: todayAlmaty(),
          organizer_id: account.userId,
          telegram_chat_id: String(ctx.chat.id),
        })
        .select("invite_code, name")
        .single();
      if (error || !group) {
        await ctx.reply("Не удалось создать группу. Проверьте подключение к Supabase.");
        return;
      }
      const link = telegramInviteLink(group.invite_code as string);
      await ctx.reply(
        `Группа «${group.name}» создана.\nБюджет 10 000 ₸. Код: ${group.invite_code}\n\nНажмите «Вступить» (и запустите бота в личке через /start). Когда соберутся участники, организатор пишет /draw — пары придут в личку.`,
        { reply_markup: { inline_keyboard: [[{ text: "Вступить", url: link }]] } },
      );
    } catch (error) {
      await ctx.reply(error instanceof HttpError ? error.message : "Не удалось создать обмен.");
    }
  });

  bot.command("draw", async (ctx) => {
    if (!isGroup(ctx.chat.type) || !ctx.from) {
      await ctx.reply("Команда /draw работает в групповом чате, где уже есть /santa.");
      return;
    }
    try {
      const db = admin();
      const { data: secret } = await db.from("profile_secrets").select("user_id").eq("telegram_id", String(ctx.from.id)).maybeSingle();
      if (!secret?.user_id) {
        await ctx.reply("Сначала откройте бота в личных сообщениях и нажмите /start.");
        return;
      }
      const { data: group } = await db
        .from("groups")
        .select("id, organizer_id, invite_code, name")
        .eq("telegram_chat_id", String(ctx.chat.id))
        .eq("status", "gathering")
        .order("created_at", { ascending: false })
        .limit(1)
        .maybeSingle();
      if (!group) {
        await ctx.reply("Нет активной группы для жеребьёвки. Отправьте /santa или /santa КОД.");
        return;
      }
      if (group.organizer_id !== secret.user_id) {
        await ctx.reply("Жеребьёвку запускает организатор группы.");
        return;
      }
      try {
        await performDraw(db, group.id as string, secret.user_id as string);
      } catch (drawErr) {
        const message = drawErr instanceof HttpError ? drawErr.message : "Жеребьёвка не запустилась.";
        if (message.includes("минимум два")) {
          const link = telegramInviteLink(group.invite_code as string);
          await ctx.reply(
            `В «${group.name}» пока меньше двух участников.\n\nПопросите друзей нажать «Вступить» ниже (или перешлите код ${group.invite_code}), а затем снова отправьте /draw.`,
            { reply_markup: { inline_keyboard: [[{ text: "Вступить", url: link }]] } },
          );
          return;
        }
        await ctx.reply(message);
      }
    } catch (error) {
      await ctx.reply(error instanceof HttpError ? error.message : "Жеребьёвка не запустилась.");
    }
  });

  bot.on("message:text", async (ctx) => {
    if (ctx.chat.type !== "private" || ctx.message.text.startsWith("/")) return;
    const replyId = ctx.message.reply_to_message?.message_id;
    if (!replyId || !ctx.from) return;
    try {
      const matched = await answerElfByReply(String(ctx.from.id), String(replyId), ctx.message.text);
      if (matched) await ctx.reply("Эльф передал ответ. Кто спросил — останется тайной.");
    } catch (error) {
      console.error("elf reply", error instanceof Error ? error.message : "error");
    }
  });

  bot.catch((error) => {
    console.error("bot", error.message);
  });

  return bot;
}
