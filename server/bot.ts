import { Bot } from "grammy";
import { addDays, defaultGiftDate, todayAlmaty } from "./dates.js";
import { performDraw } from "./draw-service.js";
import { answerElfByReply } from "./elf.js";
import { HttpError } from "./http.js";
import { BOT_TEXT, normalizeLocale, resolveTelegramLocale, type Locale } from "./i18n.js";
import { admin } from "./supabase.js";
import { botToken, botUsername, telegramInviteLink, webAppUrl } from "./telegram-api.js";
import { ensureTelegramUser } from "./telegram-user.js";

let bot: Bot | null = null;

function appButton(locale: Locale, code?: string | null, allowWebApp = true) {
  const t = BOT_TEXT[locale];
  const base = webAppUrl();
  const label = code ? t.btnJoin : t.btnOpenApp;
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

function santaKeyboard(locale: Locale, groupId: string, inviteCode: string) {
  const t = BOT_TEXT[locale];
  const link = telegramInviteLink(inviteCode);
  return {
    inline_keyboard: [
      [{ text: t.btnJoinShort, url: link }],
      [
        { text: t.pickTomorrow, callback_data: `dp:${groupId}:1` },
        { text: t.pick3Days, callback_data: `dp:${groupId}:3` },
        { text: t.pickManual, callback_data: `dp:${groupId}:0` },
      ],
    ],
  };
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
    const db = admin();
    let locale: Locale = normalizeLocale(ctx.from?.language_code);
    if (ctx.from) {
      try {
        const account = await ensureTelegramUser({
          id: ctx.from.id,
          first_name: ctx.from.first_name,
          last_name: ctx.from.last_name,
          username: ctx.from.username,
          language_code: ctx.from.language_code,
        });
        locale = account.locale;
      } catch {
        locale = await resolveTelegramLocale(db, ctx.from.id, ctx.from.language_code);
      }
    }
    const t = BOT_TEXT[locale];
    const code = typeof ctx.match === "string" ? ctx.match.trim() : "";
    const allowWebApp = !isGroup(ctx.chat.type);
    const lines = [t.startTitle, "", t.startBody];
    if (code) lines.push("", t.startCode(code), telegramInviteLink(code));
    lines.push("", t.startDmHint);
    await ctx.reply(lines.join("\n"), { reply_markup: appButton(locale, code || null, allowWebApp) });
  });

  bot.command("help", async (ctx) => {
    const db = admin();
    const locale = await resolveTelegramLocale(db, ctx.from?.id, ctx.from?.language_code);
    const allowWebApp = !isGroup(ctx.chat.type);
    await ctx.reply(BOT_TEXT[locale].helpText, { reply_markup: appButton(locale, null, allowWebApp) });
  });

  bot.command("lang", async (ctx) => {
    const db = admin();
    const locale = await resolveTelegramLocale(db, ctx.from?.id, ctx.from?.language_code);
    await ctx.reply(BOT_TEXT[locale].langPrompt, {
      reply_markup: {
        inline_keyboard: [
          [
            { text: "Русский", callback_data: "lang:ru" },
            { text: "Қазақша", callback_data: "lang:kk" },
            { text: "English", callback_data: "lang:en" },
          ],
        ],
      },
    });
  });

  bot.command("santa", async (ctx) => {
    const db = admin();
    const initialLocale = await resolveTelegramLocale(db, ctx.from?.id, ctx.from?.language_code);
    if (!isGroup(ctx.chat.type) || !ctx.from) {
      await ctx.reply(BOT_TEXT[initialLocale].santaGroupOnly);
      return;
    }
    try {
      const account = await ensureTelegramUser({
        id: ctx.from.id,
        first_name: ctx.from.first_name,
        last_name: ctx.from.last_name,
        username: ctx.from.username,
        language_code: ctx.from.language_code,
      });
      const locale = account.locale;
      const t = BOT_TEXT[locale];

      const { data: existing } = await db
        .from("groups")
        .select("id, name, invite_code, budget_kzt, status")
        .eq("telegram_chat_id", String(ctx.chat.id))
        .eq("status", "gathering")
        .order("created_at", { ascending: true })
        .limit(1)
        .maybeSingle();

      const argCode = typeof ctx.match === "string" ? ctx.match.trim().toUpperCase() : "";
      if (argCode.length >= 4) {
        const { data: byCode } = await db
          .from("groups")
          .select("id, name, invite_code, budget_kzt, organizer_id, status")
          .eq("invite_code", argCode)
          .maybeSingle();
        if (!byCode) {
          await ctx.reply(t.groupNotFound(argCode));
          return;
        }
        if (byCode.organizer_id !== account.userId) {
          await ctx.reply(t.onlyOrgLink);
          return;
        }
        if (existing && existing.id !== byCode.id) {
          await ctx.reply(t.chatBusy(existing.name as string, existing.invite_code as string));
          return;
        }
        await db.from("groups").update({ telegram_chat_id: String(ctx.chat.id) }).eq("id", byCode.id);
        const link = telegramInviteLink(byCode.invite_code as string);
        await ctx.reply(t.linkedOk(byCode.name as string, byCode.invite_code as string), {
          reply_markup: { inline_keyboard: [[{ text: t.btnJoinShort, url: link }]] },
        });
        return;
      }

      if (existing) {
        const link = telegramInviteLink(existing.invite_code as string);
        await ctx.reply(t.alreadyGathering(existing.name as string, existing.invite_code as string), {
          reply_markup: { inline_keyboard: [[{ text: t.btnJoinShort, url: link }]] },
        });
        return;
      }

      const title =
        "title" in ctx.chat && ctx.chat.title ? t.createdTitle(ctx.chat.title) : t.createdFallbackTitle;
      const { data: group, error } = await db
        .from("groups")
        .insert({
          name: title.slice(0, 80),
          budget_kzt: 10000,
          draw_at: null,
          gift_date: defaultGiftDate(),
          wishlist_deadline: todayAlmaty(),
          organizer_id: account.userId,
          telegram_chat_id: String(ctx.chat.id),
        })
        .select("id, invite_code, name")
        .single();

      if (error?.code === "23505") {
        const { data: concurrent } = await db
          .from("groups")
          .select("id, name, invite_code")
          .eq("telegram_chat_id", String(ctx.chat.id))
          .eq("status", "gathering")
          .order("created_at", { ascending: true })
          .limit(1)
          .maybeSingle();
        if (concurrent) {
          const link = telegramInviteLink(concurrent.invite_code as string);
          await ctx.reply(t.alreadyGathering(concurrent.name as string, concurrent.invite_code as string), {
            reply_markup: { inline_keyboard: [[{ text: t.btnJoinShort, url: link }]] },
          });
          return;
        }
      }

      if (error || !group) {
        await ctx.reply(t.createdErr);
        return;
      }

      await ctx.reply(t.createdMsg(group.name as string, group.invite_code as string), {
        reply_markup: santaKeyboard(locale, group.id as string, group.invite_code as string),
      });
    } catch (error) {
      await ctx.reply(error instanceof HttpError ? error.message : BOT_TEXT[initialLocale].createFail);
    }
  });

  bot.on("callback_query:data", async (ctx) => {
    const data = ctx.callbackQuery.data || "";
    const db = admin();

    if (data.startsWith("lang:") && ctx.from) {
      const nextLocale = normalizeLocale(data.slice("lang:".length));
      const account = await ensureTelegramUser({
        id: ctx.from.id,
        first_name: ctx.from.first_name,
        last_name: ctx.from.last_name,
        username: ctx.from.username,
        language_code: nextLocale,
      });
      await db.from("profiles").update({ locale: nextLocale }).eq("id", account.userId);
      await ctx.answerCallbackQuery({ text: BOT_TEXT[nextLocale].langSaved });
      await ctx.reply(BOT_TEXT[nextLocale].langSaved);
      return;
    }

    if (data.startsWith("dp:") && ctx.from) {
      const [, groupId, daysRaw] = data.split(":");
      const locale = await resolveTelegramLocale(db, ctx.from.id, ctx.from.language_code);
      const t = BOT_TEXT[locale];
      if (!groupId) {
        await ctx.answerCallbackQuery();
        return;
      }

      const { data: secret } = await db
        .from("profile_secrets")
        .select("user_id")
        .eq("telegram_id", String(ctx.from.id))
        .maybeSingle();
      const { data: group } = await db
        .from("groups")
        .select("id, organizer_id, status, gift_date, invite_code")
        .eq("id", groupId)
        .maybeSingle();

      if (!group || !secret?.user_id || group.organizer_id !== secret.user_id) {
        await ctx.answerCallbackQuery({ text: t.onlyOrgPick, show_alert: true });
        return;
      }
      if (group.status !== "gathering") {
        await ctx.answerCallbackQuery({ text: t.drawFail, show_alert: true });
        return;
      }

      const days = Number(daysRaw);
      let nextDrawAt: string | null = null;
      let label: string = t.pickManual;
      if (days === 1 || days === 3) {
        const isoDate = addDays(todayAlmaty(), days);
        if (isoDate > (group.gift_date as string)) {
          await ctx.answerCallbackQuery({ text: t.pickTooLate, show_alert: true });
          return;
        }
        nextDrawAt = `${isoDate}T12:00:00+05:00`;
        label = days === 1 ? t.pickTomorrow : t.pick3Days;
      }

      await db
        .from("groups")
        .update({
          draw_at: nextDrawAt,
          ...(nextDrawAt ? { wishlist_deadline: nextDrawAt.slice(0, 10) } : {}),
        })
        .eq("id", groupId);

      await ctx.answerCallbackQuery({ text: t.pickUpdated(label) });
      return;
    }

    await ctx.answerCallbackQuery();
  });

  bot.command("draw", async (ctx) => {
    const db = admin();
    const locale = await resolveTelegramLocale(db, ctx.from?.id, ctx.from?.language_code);
    const t = BOT_TEXT[locale];
    if (!isGroup(ctx.chat.type) || !ctx.from) {
      await ctx.reply(t.drawGroupOnly);
      return;
    }
    try {
      const { data: secret } = await db
        .from("profile_secrets")
        .select("user_id")
        .eq("telegram_id", String(ctx.from.id))
        .maybeSingle();
      if (!secret?.user_id) {
        await ctx.reply(t.startPrivateFirst);
        return;
      }
      const { data: group } = await db
        .from("groups")
        .select("id, organizer_id, invite_code, name")
        .eq("telegram_chat_id", String(ctx.chat.id))
        .eq("status", "gathering")
        .order("created_at", { ascending: true })
        .limit(1)
        .maybeSingle();
      if (!group) {
        await ctx.reply(t.noActiveGroup);
        return;
      }
      if (group.organizer_id !== secret.user_id) {
        await ctx.reply(t.onlyOrgDraw);
        return;
      }
      try {
        await performDraw(db, group.id as string, secret.user_id as string);
      } catch (drawErr) {
        const message = drawErr instanceof HttpError ? drawErr.message : t.drawFail;
        if (message.includes("минимум два")) {
          const link = telegramInviteLink(group.invite_code as string);
          await ctx.reply(t.needTwoMembers(group.name as string, group.invite_code as string), {
            reply_markup: { inline_keyboard: [[{ text: t.btnJoinShort, url: link }]] },
          });
          return;
        }
        await ctx.reply(message);
      }
    } catch (error) {
      await ctx.reply(error instanceof HttpError ? error.message : t.drawFail);
    }
  });

  bot.on("message:text", async (ctx) => {
    if (ctx.chat.type !== "private" || ctx.message.text.startsWith("/")) return;
    const replyId = ctx.message.reply_to_message?.message_id;
    if (!replyId || !ctx.from) return;
    try {
      const db = admin();
      const matched = await answerElfByReply(String(ctx.from.id), String(replyId), ctx.message.text);
      if (matched) {
        const locale = await resolveTelegramLocale(db, ctx.from.id, ctx.from.language_code);
        await ctx.reply(BOT_TEXT[locale].elfReplyAck);
      }
    } catch (error) {
      console.error("elf reply", error instanceof Error ? error.message : "error");
    }
  });

  bot.catch((error) => {
    console.error("bot", error.message);
  });

  return bot;
}
