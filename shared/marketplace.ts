import { detectCurrency, type MoneyCurrency } from "./money.js";

export type ParsedProduct = {
  title: string | null;
  image: string | null;
  amount: number | null;
  currency: MoneyCurrency;
  source: "kaspi" | "ozon" | "wildberries" | "generic";
};

export function marketplaceSource(hostname: string): ParsedProduct["source"] {
  const host = hostname.toLowerCase().replace(/^www\./, "");
  if (host === "kaspi.kz" || host.endsWith(".kaspi.kz")) return "kaspi";
  if (host === "ozon.ru" || host === "ozon.kz" || host.endsWith(".ozon.ru") || host.endsWith(".ozon.kz")) return "ozon";
  if (
    host === "wildberries.ru" ||
    host === "wildberries.kz" ||
    host === "wb.ru" ||
    host.endsWith(".wildberries.ru") ||
    host.endsWith(".wildberries.kz") ||
    host.endsWith(".wbbasket.ru")
  ) {
    return "wildberries";
  }
  return "generic";
}

export function defaultCurrencyForHost(hostname: string): MoneyCurrency {
  const host = hostname.toLowerCase();
  if (host.includes("kaspi.kz") || host.endsWith(".kz")) return "KZT";
  if (host.includes("ozon.ru") || host.includes("wildberries.ru") || host.includes("wb.ru")) return "RUB";
  return "UNKNOWN";
}

export function wildberriesArticle(url: string): string | null {
  const match = url.match(/\/catalog\/(\d+)(?:\/|$)/i);
  return match?.[1] ?? null;
}

export function ozonProductPath(url: string): string | null {
  try {
    const parsed = new URL(url);
    const match = parsed.pathname.match(/\/product\/([^/?#]+)/i);
    return match?.[1] ?? null;
  } catch {
    return null;
  }
}

export function titleFromProductSlug(url: URL, source: ParsedProduct["source"]): string | null {
  let slug: string | null = null;
  if (source === "kaspi") {
    const match = url.pathname.match(/\/shop\/p\/([a-z0-9-]+?)(?:-\d+)?\/?$/i);
    slug = match?.[1] ?? null;
  } else if (source === "ozon") {
    const match = url.pathname.match(/\/product\/([a-z0-9-]+?)(?:-\d+)?\/?$/i);
    slug = match?.[1] ?? null;
  }
  if (!slug) return null;
  const words = slug.split("-").filter((w) => Boolean(w) && !/^\d+$/.test(w)).slice(0, 7);
  if (!words.length) return null;
  const joined = words.join(" ");
  return joined.charAt(0).toUpperCase() + joined.slice(1);
}

export function parseWildberriesCard(payload: unknown): { title: string | null; amount: number | null } {
  const products = (payload as { data?: { products?: unknown[] } })?.data?.products;
  const product = Array.isArray(products) ? (products[0] as Record<string, unknown> | undefined) : undefined;
  if (!product) return { title: null, amount: null };
  const name = typeof product.name === "string" ? product.name : null;
  const brand = typeof product.brand === "string" ? product.brand : null;
  const title = [brand, name].filter(Boolean).join(" ").trim() || name;

  const salePriceU = typeof product.salePriceU === "number" ? product.salePriceU : null;
  const priceU = typeof product.priceU === "number" ? product.priceU : null;
  const sizes = Array.isArray(product.sizes) ? product.sizes : [];
  const sizePrice = (sizes[0] as { price?: { product?: number; total?: number } } | undefined)?.price;
  const kopeks = sizePrice?.product ?? sizePrice?.total ?? salePriceU ?? priceU;
  const amount = typeof kopeks === "number" && kopeks > 0 ? Math.round(kopeks) / 100 : null;
  return { title, amount };
}

function metaContent(html: string, key: string): string | null {
  const patterns = [
    new RegExp(`<meta[^>]+(?:property|name|itemprop)=["']${key}["'][^>]+content=["']([^"']+)["']`, "i"),
    new RegExp(`<meta[^>]+content=["']([^"']+)["'][^>]+(?:property|name|itemprop)=["']${key}["']`, "i"),
  ];
  for (const pattern of patterns) {
    const match = html.match(pattern);
    if (match?.[1]) return decodeHtml(match[1]).trim();
  }
  return null;
}

function decodeHtml(value: string): string {
  return value
    .replace(/&amp;/g, "&")
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&nbsp;/g, " ")
    .replace(/&#x([0-9a-f]+);/gi, (_, hex: string) => {
      const cp = Number.parseInt(hex, 16);
      return Number.isFinite(cp) ? String.fromCodePoint(cp) : "";
    })
    .replace(/&#(\d+);/g, (_, code: string) => {
      const cp = Number(code);
      return Number.isFinite(cp) ? String.fromCodePoint(cp) : "";
    });
}

function readNumber(raw: string | null): number | null {
  if (!raw) return null;
  const cleaned = raw.replace(/\s/g, "").replace(",", ".").replace(/[^\d.]/g, "");
  if (!cleaned) return null;
  const value = Number(cleaned);
  return Number.isFinite(value) && value > 0 ? value : null;
}

function fromJsonLd(html: string): { title: string | null; image: string | null; amount: number | null; currency: MoneyCurrency } {
  const blocks = [...html.matchAll(/<script[^>]*type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi)];
  for (const block of blocks) {
    const raw = block[1]?.trim();
    if (!raw) continue;
    try {
      const parsed = JSON.parse(raw) as unknown;
      const found = findProduct(parsed);
      if (found) return found;
    } catch {
      continue;
    }
  }
  return { title: null, image: null, amount: null, currency: "UNKNOWN" };
}

function findProduct(node: unknown): { title: string | null; image: string | null; amount: number | null; currency: MoneyCurrency } | null {
  if (!node || typeof node !== "object") return null;
  if (Array.isArray(node)) {
    for (const item of node) {
      const found = findProduct(item);
      if (found?.title || found?.amount) return found;
    }
    return null;
  }
  const record = node as Record<string, unknown>;
  const type = record["@type"];
  const types = Array.isArray(type) ? type.map(String) : [String(type ?? "")];
  if (types.some((item) => item.toLowerCase() === "product")) {
    const offers = (record.offers ?? {}) as Record<string, unknown>;
    const offer = Array.isArray(offers) ? (offers[0] as Record<string, unknown>) : offers;
    const imageRaw = record.image;
    const image = Array.isArray(imageRaw)
      ? String(imageRaw[0] ?? "")
      : typeof imageRaw === "object" && imageRaw && "url" in imageRaw
        ? String((imageRaw as { url?: string }).url ?? "")
        : typeof imageRaw === "string"
          ? imageRaw
          : null;
    const priceRaw = offer?.price ?? offer?.lowPrice;
    return {
      title: typeof record.name === "string" ? record.name : null,
      image: image || null,
      amount: readNumber(priceRaw != null ? String(priceRaw) : null),
      currency: detectCurrency(typeof offer?.priceCurrency === "string" ? offer.priceCurrency : null),
    };
  }
  if (record["@graph"]) return findProduct(record["@graph"]);
  return null;
}

function priceFromText(html: string): { amount: number | null; currency: MoneyCurrency } {
  const tenge = html.match(/(\d[\d\s]{1,12})\s*(?:₸|тг\b|тенге)/i);
  if (tenge?.[1]) return { amount: readNumber(tenge[1]), currency: "KZT" };
  const rub = html.match(/(\d[\d\s]{1,12})\s*(?:₽|руб(?:\.|лей|ля)?)/i);
  if (rub?.[1]) return { amount: readNumber(rub[1]), currency: "RUB" };
  return { amount: null, currency: "UNKNOWN" };
}

export function parseProductHtml(html: string, pageUrl: string): ParsedProduct {
  let hostname = "";
  try {
    hostname = new URL(pageUrl).hostname;
  } catch {
    hostname = "";
  }
  const source = hostname ? marketplaceSource(hostname) : "generic";
  const fallbackCurrency = hostname ? defaultCurrencyForHost(hostname) : "UNKNOWN";
  const ld = fromJsonLd(html);
  const textPrice = priceFromText(html);
  const ogTitle = metaContent(html, "og:title") ?? metaContent(html, "twitter:title");
  const ogImage = metaContent(html, "og:image") ?? metaContent(html, "twitter:image");
  const metaPrice =
    readNumber(metaContent(html, "product:price:amount")) ??
    readNumber(metaContent(html, "og:price:amount")) ??
    readNumber(metaContent(html, "price"));
  const metaCurrency = detectCurrency(
    metaContent(html, "product:price:currency") ?? metaContent(html, "og:price:currency"),
    "UNKNOWN",
  );

  const title = cleanTitle(ld.title ?? ogTitle, source);
  const image = ld.image ?? ogImage;
  const amount = ld.amount ?? metaPrice ?? textPrice.amount;
  let currency: MoneyCurrency = "UNKNOWN";
  if (ld.currency !== "UNKNOWN") currency = ld.currency;
  else if (metaCurrency !== "UNKNOWN") currency = metaCurrency;
  else if (textPrice.currency !== "UNKNOWN") currency = textPrice.currency;
  else currency = fallbackCurrency;

  return { title, image, amount, currency, source };
}

function cleanTitle(title: string | null, source: ParsedProduct["source"]): string | null {
  if (!title) return null;
  let trimmed = title.replace(/\s+/g, " ").trim();
  if (source === "kaspi") {
    trimmed = trimmed
      .replace(/^Купить\s+/i, "")
      .replace(/\s+[–-]\s*Магазин на Kaspi\.kz$/i, "")
      .replace(/\s+в\s+(?:Алматы|Астане|Шымкенте|Караганде|Казахстане)$/i, "")
      .trim();
  }
  if (!trimmed) return null;
  return trimmed.slice(0, 180);
}

const BLOCKED_HOSTS = new Set(["localhost", "metadata.google.internal", "metadata.internal"]);

export function assertPublicHttpsUrl(raw: string): URL {
  let url: URL;
  try {
    url = new URL(raw.trim());
  } catch {
    throw new Error("Некорректная ссылка");
  }
  if (url.protocol !== "https:") throw new Error("Нужна ссылка https");
  const host = url.hostname.toLowerCase();
  if (BLOCKED_HOSTS.has(host) || host.endsWith(".local") || host.endsWith(".internal") || host.endsWith(".localhost")) {
    throw new Error("Эта ссылка не поддерживается");
  }
  if (!/[a-z]/i.test(host)) throw new Error("Эта ссылка не поддерживается");
  if (host.includes(":") || /^\d+\.\d+\.\d+\.\d+$/.test(host)) throw new Error("Эта ссылка не поддерживается");
  return url;
}
