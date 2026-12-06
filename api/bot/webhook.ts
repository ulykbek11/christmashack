import type { VercelRequest, VercelResponse } from "@vercel/node";
import { getBot } from "../../server/bot.js";

export default async function handler(req: VercelRequest, res: VercelResponse) {
  if (req.method === "GET") {
    res.status(200).json({ ok: true });
    return;
  }
  if (req.method !== "POST") {
    res.status(405).json({ ok: false });
    return;
  }

  const secret = process.env.TELEGRAM_WEBHOOK_SECRET?.trim();
  if (!secret) {
    res.status(500).json({ ok: false, error: "webhook secret missing" });
    return;
  }
  const header = req.headers["x-telegram-bot-api-secret-token"];
  if (header !== secret) {
    res.status(401).json({ ok: false });
    return;
  }

  const bot = getBot();
  if (!bot) {
    res.status(503).json({ ok: false });
    return;
  }

  try {
    if (!bot.isInited()) {
      await bot.init();
    }
    const update = typeof req.body === "string" ? JSON.parse(req.body) : req.body;
    await bot.handleUpdate(update);
    res.status(200).json({ ok: true });
  } catch (error) {
    console.error("webhook", error instanceof Error ? error.message : "error");
    res.status(500).json({ ok: false });
  }
}
