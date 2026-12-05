import { assertPublicHttpsUrl, marketplaceSource, parseProductHtml, parseWildberriesCard, wildberriesArticle } from "../shared/marketplace.js";
import { toKzt, type MoneyCurrency } from "../shared/money.js";
import { httpError } from "./http.js";

const FALLBACK_RUB = 6.5;

async function fetchPublic(raw: string, depth = 0): Promise<{ text: string; contentType: string }> {
  const url = assertPublicHttpsUrl(raw);
  const response = await fetch(url, {
    redirect: "manual",
    signal: AbortSignal.timeout(8000),
    headers: {
      "User-Agent": "SecretSantaWishlist/1.0",
      Accept: "text/html,application/json;q=0.9,*/*;q=0.8",
    },
  });
  if ([301, 302, 303, 307, 308].includes(response.status)) {
    const location = response.headers.get("location");
    if (!location || depth >= 3) throw httpError(422, "Слишком много перенаправлений");
    return fetchPublic(new URL(location, url).toString(), depth + 1);
  }
  if (!response.ok) throw httpError(422, "Магазин не отдал страницу. Заполните карточку вручную.");
  const text = (await response.text()).slice(0, 500_000);
  return { text, contentType: response.headers.get("content-type") || "" };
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
    // The fixed rate below keeps the form usable.
  }
  return { rate: FALLBACK_RUB, source: "fallback" };
}

export async function previewProduct(rawUrl: string): Promise<{
  title: string | null;
  image: string | null;
  priceKzt: number | null;
  source: string;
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
        // HTML tags below are the fallback.
      }
    }
  }

  if (!title || amount == null || !image) {
    try {
      const html = await fetchPublic(page.toString());
      if (!html.contentType.includes("json") || source !== "wildberries") {
        const parsed = parseProductHtml(html.text, page.toString());
        title = title || parsed.title;
        image = image || parsed.image;
        if (amount == null && parsed.amount != null) {
          amount = parsed.amount;
          currency = parsed.currency;
        }
      }
    } catch (error) {
      if (!title && amount == null) {
        throw error instanceof Error ? error : httpError(422, "Не удалось прочитать ссылку");
      }
    }
  }

  const rate = await rubPerKzt();
  const priceKzt = amount != null ? toKzt(amount, currency, rate.rate) : null;
  const note = !title && priceKzt == null
    ? "Ничего не нашли — заполните вручную."
    : priceKzt == null
      ? "Название нашли, цену в тенге — нет. Можно вписать свою."
      : currency === "RUB"
        ? `Цена пересчитана из рублей по курсу ${rate.rate.toFixed(2)}${rate.source === "fallback" ? " (запасной)" : ""}.`
        : "Данные с страницы товара. Проверьте перед сохранением.";

  return { title, image, priceKzt, source, note };
}
