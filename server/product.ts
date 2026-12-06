import {
  assertPublicHttpsUrl,
  marketplaceSource,
  parseProductHtml,
  parseWildberriesCard,
  titleFromProductSlug,
  wildberriesArticle,
} from "../shared/marketplace.js";
import { toKzt, type MoneyCurrency } from "../shared/money.js";
import { httpError } from "./http.js";

const FALLBACK_RUB = 6.5;

async function fetchPublic(raw: string, depth = 0): Promise<{ text: string; contentType: string; finalUrl: string }> {
  const url = assertPublicHttpsUrl(raw);
  const response = await fetch(url, {
    redirect: "manual",
    signal: AbortSignal.timeout(8000),
    headers: {
      "User-Agent":
        "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1",
      Accept: "text/html,application/json;q=0.9,*/*;q=0.8",
      "Accept-Language": "ru-RU,ru;q=0.9,en;q=0.5",
    },
  });
  if ([301, 302, 303, 307, 308].includes(response.status)) {
    const location = response.headers.get("location");
    if (!location || depth >= 5) throw httpError(422, "Слишком много перенаправлений");
    return fetchPublic(new URL(location, url).toString(), depth + 1);
  }
  if (!response.ok) throw httpError(422, "Магазин ограничил автоматическое чтение страницы.");
  const text = (await response.text()).slice(0, 500_000);
  return { text, contentType: response.headers.get("content-type") || "", finalUrl: url.toString() };
}

function wbBasketHost(vol: number): string {
  const ranges: [number, string][] = [
    [143, "01"], [287, "02"], [431, "03"], [719, "04"], [1007, "05"],
    [1061, "06"], [1115, "07"], [1169, "08"], [1313, "09"], [1601, "10"],
    [1655, "11"], [1919, "12"], [2045, "13"], [2189, "14"], [2405, "15"],
    [2621, "16"], [2837, "17"], [3053, "18"], [3269, "19"], [3485, "20"],
    [3701, "21"], [3917, "22"], [4133, "23"], [4349, "24"], [4565, "25"],
  ];
  for (const [max, code] of ranges) {
    if (vol <= max) return `basket-${code}.wbbasket.ru`;
  }
  return "basket-26.wbbasket.ru";
}

async function fetchWbBasket(article: string): Promise<{ title: string | null; image: string | null }> {
  const nm = Number(article);
  if (!Number.isFinite(nm) || nm <= 0) return { title: null, image: null };
  const vol = Math.floor(nm / 100000);
  const part = Math.floor(nm / 1000);
  const host = wbBasketHost(vol);
  const base = `https://${host}/vol${vol}/part${part}/${nm}`;
  const card = await fetchPublic(`${base}/info/ru/card.json`);
  const parsed = JSON.parse(card.text) as { imt_name?: string; subj_name?: string };
  const title = parsed.imt_name?.trim() || parsed.subj_name?.trim() || null;
  const image = `${base}/images/c516x688/1.webp`;
  return { title, image };
}

async function rubPerKzt(): Promise<{ rate: number; source: "env" | "live" | "fallback" }> {
  const fromEnv = Number(process.env.RUB_KZT_RATE);
  if (Number.isFinite(fromEnv) && fromEnv > 0) return { rate: fromEnv, source: "env" };
  try {
    const response = await fetch("https://open.er-api.com/v6/latest/RUB", { signal: AbortSignal.timeout(4000) });
    const json = (await response.json()) as { rates?: { KZT?: number } };
    const rate = json.rates?.KZT;
    if (typeof rate === "number" && rate > 0) return { rate, source: "live" };
  } catch {
    // Fixed fallback keeps the preview usable.
  }
  return { rate: FALLBACK_RUB, source: "fallback" };
}

function extractOgUrl(html: string): string | null {
  const match = html.match(/<meta[^>]+property=["']og:url["'][^>]+content=["']([^"']+)["']/i);
  if (!match?.[1]) return null;
  return match[1].replace(/&amp;/g, "&").trim();
}

export async function previewProduct(rawUrl: string): Promise<{
  title: string | null;
  image: string | null;
  priceKzt: number | null;
  source: string;
  blocked: boolean;
  note: string;
}> {
  let page: URL;
  try {
    page = assertPublicHttpsUrl(rawUrl);
  } catch (error) {
    throw httpError(400, error instanceof Error ? error.message : "Некорректная ссылка");
  }
  const source = marketplaceSource(page.hostname);
  let title: string | null = null;
  let image: string | null = null;
  let amount: number | null = null;
  let currency: MoneyCurrency = source === "kaspi" ? "KZT" : source === "generic" ? "UNKNOWN" : "RUB";
  let blocked = false;
  let resolvedPage = page;

  if (source === "wildberries") {
    const article = wildberriesArticle(page.toString());
    if (article) {
      try {
        const card = await fetchPublic(`https://card.wb.ru/cards/v2/detail?appType=1&curr=rub&dest=-1257786&nm=${article}`);
        const parsed = parseWildberriesCard(JSON.parse(card.text));
        title = parsed.title;
        amount = parsed.amount;
        currency = "RUB";
      } catch {
        // Fallback to static wbbasket CDN below.
      }
      if (!title || !image) {
        try {
          const basket = await fetchWbBasket(article);
          title = title || basket.title;
          image = image || basket.image;
        } catch {
          // HTML fallback below.
        }
      }
    }
  }

  if (!title || amount == null || !image) {
    try {
      const html = await fetchPublic(page.toString());
      resolvedPage = new URL(html.finalUrl);
      if (!html.contentType.includes("json") || source !== "wildberries") {
        const parsed = parseProductHtml(html.text, html.finalUrl);
        title = title || parsed.title;
        image = image || parsed.image;
        if (amount == null && parsed.amount != null) {
          amount = parsed.amount;
          currency = parsed.currency;
        }
        if (source === "kaspi" && (amount == null || !title)) {
          const targetUrl = extractOgUrl(html.text);
          if (targetUrl && targetUrl !== html.finalUrl) {
            try {
              resolvedPage = new URL(targetUrl);
              const targetHtml = await fetchPublic(targetUrl);
              const full = parseProductHtml(targetHtml.text, targetHtml.finalUrl);
              title = full.title || title;
              image = full.image || image;
              if (full.amount != null) {
                amount = full.amount;
                currency = full.currency;
              }
            } catch {
              blocked = true;
            }
          }
        }
      }
    } catch {
      blocked = true;
    }
  }

  if (!title && (source === "kaspi" || source === "ozon")) {
    title = titleFromProductSlug(resolvedPage, source) || titleFromProductSlug(page, source);
  }

  const rate = await rubPerKzt();
  const priceKzt = amount != null ? toKzt(amount, currency, rate.rate) : null;

  let note: string;
  if (!title && priceKzt == null && !image) {
    note =
      source === "kaspi"
        ? "Kaspi.kz ограничил автоматическую загрузку (или это короткая ссылка l.kaspi.kz). Введите название товара вручную — ссылка всё равно сохранится."
        : source === "ozon"
          ? "Ozon ограничил автоматическую загрузку. Введите название товара вручную — ссылка всё равно сохранится."
          : "Магазин ограничил автозагрузку — заполните название и комментарий вручную.";
  } else if (priceKzt == null) {
    note = blocked
      ? "Название определено из ссылки, магазин ограничил чтение цены — при необходимости уточните вручную."
      : "Название подставлено — цену можно указать вручную.";
  } else if (currency === "RUB") {
    note = `Цена пересчитана из рублей по курсу ${rate.rate.toFixed(2)}.`;
  } else {
    note = "Данные подтянулись со страницы товара.";
  }

  return { title, image, priceKzt, source, blocked, note };
}
