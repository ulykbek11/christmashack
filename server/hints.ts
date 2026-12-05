import { generateText, Output, gateway } from "ai";
import { createOpenAI } from "@ai-sdk/openai";
import type { SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";
import { fallbackGiftIdeas, type GiftIdea } from "../shared/ideas.js";
import { httpError } from "./http.js";

const ideaSchema = z.object({
  ideas: z.array(z.object({
    title: z.string(),
    why: z.string(),
    approxKzt: z.number(),
  })).length(3),
});

function model() {
  if (process.env.AI_API_KEY) {
    const provider = createOpenAI({
      apiKey: process.env.AI_API_KEY,
      baseURL: process.env.AI_BASE_URL || "https://api.openai.com/v1",
    });
    return provider.chat(process.env.AI_MODEL || "gpt-5.4-mini");
  }
  if (process.env.AI_GATEWAY_API_KEY || process.env.VERCEL_OIDC_TOKEN) {
    return gateway(process.env.AI_GATEWAY_MODEL || "openai/gpt-5.4-mini");
  }
  return null;
}

export async function giftHints(db: SupabaseClient, actorId: string, groupId: string): Promise<{ source: "ai" | "wishlist"; ideas: GiftIdea[] }> {
  const { data: assignment } = await db
    .from("assignments")
    .select("recipient_id")
    .eq("group_id", groupId)
    .eq("giver_id", actorId)
    .maybeSingle();
  if (!assignment) throw httpError(403, "Подсказки видит только даритель своего получателя");

  const { data: group } = await db.from("groups").select("budget_kzt, name").eq("id", groupId).maybeSingle();
  const budget = Number(group?.budget_kzt ?? 0);
  const { data: items } = await db
    .from("wishlist_items")
    .select("title, comment, price_kzt, is_anti")
    .eq("group_id", groupId)
    .eq("user_id", assignment.recipient_id);

  const wishlist = (items ?? []).map((item) => ({
    title: item.title as string,
    comment: (item.comment as string | null) ?? null,
    priceKzt: (item.price_kzt as number | null) ?? null,
    isAnti: Boolean(item.is_anti),
  }));
  const fallback = fallbackGiftIdeas(wishlist, budget);
  const chosen = model();
  if (!chosen) return { source: "wishlist", ideas: fallback };

  try {
    const { output } = await generateText({
      model: chosen,
      output: Output.object({ schema: ideaSchema }),
      prompt: [
        "Ты помощник Тайного Санты в Казахстане. Придумай ровно 3 идеи подарка.",
        `Бюджет до ${budget} тенге. Не предлагай то, что в списке «не дарить».`,
        "Пиши по-русски, коротко, без упоминания, что ты ИИ.",
        `Группа: ${group?.name || "Тайный Санта"}.`,
        `Вишлист JSON: ${JSON.stringify(wishlist)}`,
      ].join("\n"),
    });
    const ideas = (output?.ideas ?? []).slice(0, 3).map((idea) => ({
      title: idea.title.slice(0, 120),
      why: idea.why.slice(0, 240),
      approxKzt: Math.min(Math.max(0, Math.round(idea.approxKzt)), budget || idea.approxKzt),
    }));
    if (ideas.length < 3) return { source: "wishlist", ideas: fallback };
    return { source: "ai", ideas };
  } catch (error) {
    console.error("ai hint", error instanceof Error ? error.message : "error");
    return { source: "wishlist", ideas: fallback };
  }
}
