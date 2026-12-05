import type { VercelRequest, VercelResponse } from "@vercel/node";
import { runCron } from "../../server/cron.js";

export default async function handler(req: VercelRequest, res: VercelResponse) {
  if (req.method !== "GET" && req.method !== "POST") {
    res.status(405).json({ error: "Метод не поддерживается" });
    return;
  }
  const secret = process.env.CRON_SECRET;
  const header = req.headers.authorization;
  if (!secret || header !== `Bearer ${secret}`) {
    res.status(401).json({ error: "unauthorized" });
    return;
  }
  try {
    const result = await runCron();
    res.status(200).json({ ok: true, ...result });
  } catch (error) {
    console.error("cron", error instanceof Error ? error.message : "error");
    res.status(500).json({ error: "cron failed" });
  }
}
