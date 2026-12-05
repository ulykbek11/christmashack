export type WishlistHintItem = {
  title: string;
  comment?: string | null;
  priceKzt?: number | null;
  isAnti?: boolean;
};

export type GiftIdea = {
  title: string;
  why: string;
  approxKzt: number;
};

const GENERICS: GiftIdea[] = [
  {
    title: "Тёплый плед и какао",
    why: "Универсальный зимний набор, если в вишлисте мало конкретики.",
    approxKzt: 8000,
  },
  {
    title: "Набор чая и кружка",
    why: "Легко уложиться в бюджет и красиво упаковать.",
    approxKzt: 6000,
  },
  {
    title: "Сертификат на книгу или кофе",
    why: "Оставляет выбор получателю и не нарушает список «не дарить».",
    approxKzt: 7000,
  },
];

export function fallbackGiftIdeas(items: WishlistHintItem[], budgetKzt: number): GiftIdea[] {
  const budget = Math.max(1, Math.round(budgetKzt));
  const anti = new Set(items.filter((item) => item.isAnti).map((item) => item.title.toLowerCase()));
  const wants = items.filter((item) => !item.isAnti && item.title.trim() && !anti.has(item.title.toLowerCase()));
  const ideas: GiftIdea[] = [];

  for (const item of wants) {
    if (ideas.length >= 3) break;
    const priced = item.priceKzt && item.priceKzt > 0 ? item.priceKzt : null;
    const within = priced != null && priced <= budget;
    ideas.push({
      title: within ? item.title : `Идея по желанию «${item.title}» до ${budget.toLocaleString("ru-RU")} ₸`,
      why: item.comment?.trim()
        ? `Из вишлиста. Комментарий: ${item.comment.trim()}`
        : "Прямо из вишлиста получателя — самый безопасный выбор.",
      approxKzt: within && priced ? priced : Math.min(budget, priced ?? budget),
    });
  }

  for (const generic of GENERICS) {
    if (ideas.length >= 3) break;
    ideas.push({ ...generic, approxKzt: Math.min(generic.approxKzt, budget) });
  }

  return ideas.slice(0, 3);
}
