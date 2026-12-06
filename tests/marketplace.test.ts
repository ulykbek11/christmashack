import { describe, expect, it } from "vitest";
import { toKzt } from "../shared/money";
import {
  assertPublicHttpsUrl,
  parseProductHtml,
  parseWildberriesCard,
  titleFromProductSlug,
  wildberriesArticle,
} from "../shared/marketplace";
import { fallbackGiftIdeas } from "../shared/ideas";

const KASPI_HTML = `
<html><head>
<meta property="og:title" content="Наушники Sony WH-1000XM5">
<meta property="og:image" content="https://resources.cdn-kaspi.kz/img/headphones.jpg">
<script type="application/ld+json">
{"@type":"Product","name":"Наушники Sony WH-1000XM5","image":"https://resources.cdn-kaspi.kz/img/headphones.jpg","offers":{"price":"149990","priceCurrency":"KZT"}}
</script>
</head><body>149 990 ₸</body></html>`;

const OZON_HTML = `
<html><head>
<meta property="og:title" content="Плед клетчатый">
<meta property="og:image" content="https://ir.ozone.ru/s3/blanket.jpg">
<meta property="product:price:amount" content="1990">
<meta property="product:price:currency" content="RUB">
</head></html>`;

describe("marketplace parsing", () => {
  it("reads Kaspi JSON-LD price in tenge", () => {
    const product = parseProductHtml(KASPI_HTML, "https://kaspi.kz/shop/p/sony-123/");
    expect(product.source).toBe("kaspi");
    expect(product.title).toContain("Sony");
    expect(product.amount).toBe(149990);
    expect(product.currency).toBe("KZT");
    expect(product.image).toContain("headphones");
  });

  it("reads Ozon meta price in rubles and converts", () => {
    const product = parseProductHtml(OZON_HTML, "https://www.ozon.ru/product/pled-1/");
    expect(product.source).toBe("ozon");
    expect(product.currency).toBe("RUB");
    expect(product.amount).toBe(1990);
    expect(toKzt(product.amount!, product.currency, 6.5)).toBe(12935);
  });

  it("parses a Wildberries card payload and article id", () => {
    expect(wildberriesArticle("https://www.wildberries.ru/catalog/99887766/detail.aspx")).toBe("99887766");
    const parsed = parseWildberriesCard({
      data: { products: [{ id: 99887766, brand: "Love", name: "Кружка", salePriceU: 89900 }] },
    });
    expect(parsed.title).toBe("Love Кружка");
    expect(parsed.amount).toBe(899);
    expect(toKzt(899, "RUB", 5)).toBe(4495);
  });

  it("extracts fallback titles from Kaspi and Ozon slugs", () => {
    expect(titleFromProductSlug(new URL("https://kaspi.kz/shop/p/sony-wh-1000xm5-chernyi-104856734/"), "kaspi")).toBe(
      "Sony wh 1000xm5 chernyi",
    );
    expect(titleFromProductSlug(new URL("https://www.ozon.ru/product/teplyy-pled-novogodnij-987654321/"), "ozon")).toBe(
      "Teplyy pled novogodnij",
    );
  });

  it("rejects non-public urls", () => {
    expect(() => assertPublicHttpsUrl("http://kaspi.kz/shop")).toThrow();
    expect(() => assertPublicHttpsUrl("https://127.0.0.1/latest")).toThrow();
    expect(() => assertPublicHttpsUrl("https://localhost/admin")).toThrow();
    expect(assertPublicHttpsUrl("https://kaspi.kz/shop/p/x").hostname).toBe("kaspi.kz");
  });
});

describe("fallbackGiftIdeas", () => {
  it("returns three ideas inside the budget and skips anti-gifts", () => {
    const ideas = fallbackGiftIdeas(
      [
        { title: "Книга про Алматы", comment: "в твёрдом переплёте", priceKzt: 7000 },
        { title: "Носки с оленями", isAnti: true },
      ],
      10000,
    );
    expect(ideas).toHaveLength(3);
    expect(ideas[0]?.title).toBe("Книга про Алматы");
    expect(ideas.every((idea) => idea.approxKzt <= 10000)).toBe(true);
    expect(ideas.some((idea) => idea.title.includes("Носки"))).toBe(false);
  });
});
