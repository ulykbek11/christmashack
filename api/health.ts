import type { VercelRequest, VercelResponse } from "@vercel/node";

export default function handler(_req: VercelRequest, res: VercelResponse) {
  res.status(200).json({
    ok: true,
    supabase: Boolean((process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL) && process.env.SUPABASE_SERVICE_ROLE_KEY),
    anon: Boolean(process.env.SUPABASE_ANON_KEY || process.env.VITE_SUPABASE_ANON_KEY),
    bot: Boolean(process.env.TELEGRAM_BOT_TOKEN),
    cron: Boolean(process.env.CRON_SECRET),
    ai: Boolean(
      process.env.GEMINI_API_KEY?.trim() ||
        process.env.GOOGLE_GENERATIVE_AI_API_KEY?.trim() ||
        process.env.AI_API_KEY?.trim() ||
        process.env.AI_GATEWAY_API_KEY?.trim() ||
        process.env.VERCEL_OIDC_TOKEN?.trim(),
    ),
    dgis: Boolean(process.env.DGIS_API_KEY?.trim() || process.env.TWOGIS_API_KEY?.trim()),
  });
}
