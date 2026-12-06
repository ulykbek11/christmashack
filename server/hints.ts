import { generateText, Output, gateway } from "ai";
import { createOpenAI } from "@ai-sdk/openai";
import type { SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";
import { buildShopLinks, fallbackGiftIdeas, type GiftIdea } from "../shared/ideas.js";
import { httpError } from "./http.js";
import { resolveUserLocale } from "./i18n.js";

const ideaSchema = z.object({
  ideas: z
    .array(
      z.object({
        title: z.string(),
        why: z.string(),
        approxKzt: z.number(),
        searchQuery: z.string().optional(),
      }),
    )
    .length(3),
});

function geminiKey(): string | null {
  return (process.env.GEMINI_API_KEY || process.env.GOOGLE_GENERATIVE_AI_API_KEY || "").trim() || null;
}

function model() {
  if (process.env.AI_API_KEY?.trim()) {
    const provider = createOpenAI({
      apiKey: process.env.AI_API_KEY.trim(),
      baseURL: process.env.AI_BASE_URL?.trim() || "https://api.openai.com/v1",
    });
    return provider.chat(process.env.AI_MODEL?.trim() || "gpt-5.4-mini");
  }
  if (process.env.AI_GATEWAY_API_KEY?.trim() || process.env.VERCEL_OIDC_TOKEN?.trim()) {
    return gateway(process.env.AI_GATEWAY_MODEL?.trim() || "openai/gpt-5.4-mini");
  }
  return null;
}

async function generateWithGemini(key: string, prompt: string): Promise<z.infer<typeof ideaSchema> | null> {
  const geminiModel = process.env.GEMINI_MODEL?.trim() || "gemini-2.5-flash";
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(geminiModel)}:generateContent?key=${encodeURIComponent(key)}`;
  const response = await fetch(url, {
    method: "POST",
    signal: AbortSignal.timeout(12000),
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      contents: [{ parts: [{ text: prompt }] }],
      generationConfig: {
        temperature: 0.9,
        responseMimeType: "application/json",
        responseSchema: {
          type: "OBJECT",
          properties: {
            ideas: {
              type: "ARRAY",
              items: {
                type: "OBJECT",
                properties: {
                  title: { type: "STRING" },
                  why: { type: "STRING" },
                  approxKzt: { type: "NUMBER" },
                  searchQuery: { type: "STRING" },
                },
                required: ["title", "why", "approxKzt", "searchQuery"],
              },
            },
          },
          required: ["ideas"],
        },
      },
    }),
  });
  if (!response.ok) {
    console.error("gemini hint status", response.status);
    return null;
  }
  const payload = (await response.json()) as {
    candidates?: { content?: { parts?: { text?: string }[] } }[];
  };
  const rawText = payload.candidates?.[0]?.content?.parts?.[0]?.text;
  if (!rawText) return null;
  const parsed = ideaSchema.safeParse(JSON.parse(rawText));
  return parsed.success ? parsed.data : null;
}

export async function giftHints(
  db: SupabaseClient,
  actorId: string,
  groupId: string,
): Promise<{ source: "ai" | "wishlist"; ideas: GiftIdea[] }> {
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

  const locale = await resolveUserLocale(db, actorId);
  const langInstruction =
    locale === "kk"
      ? "Write title and why in Kazakh (Қазақша)."
      : locale === "en"
        ? "Write title and why in English."
        : "Напиши title и why на русском языке.";

  const prompt = [
    "Ты помощник Тайного Санты в Казахстане. Придумай ровно 3 конкретные и оригинальные идеи подарка, похожие по смыслу или интересам на вишлист получателя (не копируй дословно одно и то же, а предложи реальные товары, которые можно найти на Kaspi, Ozon и Wildberries).",
    langInstruction,
    `Бюджет до ${budget} тенге. Строго исключи всё, что указано в списке с isAnti: true («не дарить»).`,
    "Для каждой идеи укажи:",
    "- title: короткое название товара/подарка",
    "- why: короткое объяснение, почему это подойдёт получателю",
    "- approxKzt: примерная цена в тенге (число <= бюджет)",
    "- searchQuery: короткий поисковый запрос из 2-4 слов для маркетплейсов (Kaspi, Ozon, WB)",
    `Группа: ${group?.name || "Тайный Санта"}.`,
    `Вишлист JSON: ${JSON.stringify(wishlist)}`,
  ].join("\n");

  const gKey = geminiKey();
  if (gKey) {
    try {
      const output = await generateWithGemini(gKey, prompt);
      if (output?.ideas?.length === 3) {
        return {
          source: "ai",
          ideas: output.ideas.map((idea) => {
            const title = idea.title.slice(0, 120);
            const searchQuery = (idea.searchQuery || title).slice(0, 80);
            return {
              title,
              why: idea.why.slice(0, 240),
              approxKzt: Math.min(Math.max(100, Math.round(idea.approxKzt)), budget || Math.round(idea.approxKzt)),
              searchQuery,
              links: buildShopLinks(searchQuery),
            };
          }),
        };
      }
    } catch (error) {
      console.error("gemini hint", error instanceof Error ? error.message : "error");
    }
  }

  const chosen = model();
  if (!chosen) return { source: "wishlist", ideas: fallback };

  try {
    const { output } = await generateText({
      model: chosen,
      output: Output.object({ schema: ideaSchema }),
      prompt,
    });
    const ideas = (output?.ideas ?? []).slice(0, 3).map((idea) => {
      const title = idea.title.slice(0, 120);
      const searchQuery = (idea.searchQuery || title).slice(0, 80);
      return {
        title,
        why: idea.why.slice(0, 240),
        approxKzt: Math.min(Math.max(100, Math.round(idea.approxKzt)), budget || Math.round(idea.approxKzt)),
        searchQuery,
        links: buildShopLinks(searchQuery),
      };
    });
    if (ideas.length < 3) return { source: "wishlist", ideas: fallback };
    return { source: "ai", ideas };
  } catch (error) {
    console.error("ai hint", error instanceof Error ? error.message : "error");
    return { source: "wishlist", ideas: fallback };
  }
}
