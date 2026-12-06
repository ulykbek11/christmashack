export type WishlistHintItem = {
  title: string;
  comment?: string | null;
  priceKzt?: number | null;
  isAnti?: boolean;
};

export type ShopLinks = {
  kaspi: string;
  ozon: string;
  wb: string;
};

export type GiftIdea = {
  title: string;
  why: string;
  approxKzt: number;
  searchQuery?: string;
  links?: ShopLinks;
};

export function buildShopLinks(query: string): ShopLinks {
  const q = encodeURIComponent(query.trim().slice(0, 80));
  return {
    kaspi: `https://kaspi.kz/shop/search/?text=${q}`,
    ozon: `https://www.ozon.ru/search/?text=${q}`,
    wb: `https://www.wildberries.ru/catalog/0/search.aspx?search=${q}`,
  };
}

const GENERICS: GiftIdea[] = [
  {
    title: "Тёплый плед и какао",
    why: "Универсальный зимний набор, если в вишлисте мало конкретики.",
    approxKzt: 8000,
    searchQuery: "тёплый плед",
  },
  {
    title: "Набор чая и керамическая кружка",
    why: "Легко уложиться в бюджет и красиво упаковать.",
    approxKzt: 6000,
    searchQuery: "подарочный набор чая",
  },
  {
    title: "Термокружка или сертификат",
    why: "Практичный подарок, который подойдёт почти каждому.",
    approxKzt: 7000,
    searchQuery: "термокружка",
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
    const title = within ? item.title : `Подарок по теме «${item.title}» до ${budget.toLocaleString("ru-RU")} ₸`;
    ideas.push({
      title,
      why: item.comment?.trim()
        ? `По вишлисту. Комментарий: ${item.comment.trim()}`
        : "Похоже на пожелание из вишлиста получателя.",
      approxKzt: within && priced ? priced : Math.min(budget, priced ?? budget),
      searchQuery: item.title,
      links: buildShopLinks(item.title),
    });
  }

  for (const generic of GENERICS) {
    if (ideas.length >= 3) break;
    ideas.push({
      ...generic,
      approxKzt: Math.min(generic.approxKzt, budget),
      links: buildShopLinks(generic.searchQuery || generic.title),
    });
  }

  return ideas.slice(0, 3);
}
