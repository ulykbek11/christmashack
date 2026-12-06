import { createHmac } from "node:crypto";
import { describe, expect, it } from "vitest";
import { normalizeLocale } from "../shared/i18n";
import { telegramDisplayName, verifyTelegramInitData } from "../shared/telegram";

const TOKEN = "123456:TEST_TOKEN";

function sign(fields: Record<string, string>, token = TOKEN): string {
  const dataCheckString = Object.entries(fields)
    .filter(([key]) => key !== "hash")
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([key, value]) => `${key}=${value}`)
    .join("\n");
  const secretKey = createHmac("sha256", "WebAppData").update(token).digest();
  return createHmac("sha256", secretKey).update(dataCheckString).digest("hex");
}

function encode(fields: Record<string, string>): string {
  return Object.entries(fields)
    .map(([key, value]) => `${encodeURIComponent(key)}=${encodeURIComponent(value)}`)
    .join("&");
}

describe("verifyTelegramInitData", () => {
  const now = 1_700_000_000;
  const user = { id: 42, first_name: "Айя", last_name: "Нур", username: "aya", photo_url: "https://t.me/i/u/p.jpg" };

  function payload(extra: Record<string, string> = {}) {
    const fields: Record<string, string> = {
      auth_date: String(now),
      query_id: "AAE",
      user: JSON.stringify(user),
      start_param: "AB12CD34",
      ...extra,
    };
    fields.hash = sign(fields);
    return encode(fields);
  }

  it("accepts a correctly signed payload", () => {
    const result = verifyTelegramInitData(payload(), TOKEN, now);
    expect(result).not.toBeNull();
    expect(result?.user.id).toBe(42);
    expect(result?.startParam).toBe("AB12CD34");
    expect(telegramDisplayName(result!.user)).toBe("Айя Нур");
  });

  it("rejects a tampered name", () => {
    const raw = payload();
    const forged = raw.replace(encodeURIComponent("Айя"), encodeURIComponent("Злоумышленник"));
    expect(verifyTelegramInitData(forged, TOKEN, now)).toBeNull();
  });

  it("rejects the wrong bot token and a stale auth date", () => {
    expect(verifyTelegramInitData(payload(), "999:OTHER", now)).toBeNull();
    expect(verifyTelegramInitData(payload(), TOKEN, now + 60 * 60 * 13)).toBeNull();
  });

  it("rejects a missing hash and a missing user", () => {
    const fields = { auth_date: String(now), user: JSON.stringify(user) };
    expect(verifyTelegramInitData(encode(fields), TOKEN, now)).toBeNull();
    const noUser = { auth_date: String(now), query_id: "AAE" };
    const signed = { ...noUser, hash: sign(noUser) };
    expect(verifyTelegramInitData(encode(signed), TOKEN, now)).toBeNull();
  });

  it("falls back from punctuation-only first_name to @username or Участник N", () => {
    expect(telegramDisplayName({ id: 987654, first_name: ".", username: "santa_tester" })).toBe("@santa_tester");
    expect(telegramDisplayName({ id: 987654, first_name: "." })).toBe("Участник 7654");
    expect(telegramDisplayName({ id: 12, first_name: " ", last_name: "---" })).toBe("Участник 12");
  });

  it("normalizes Telegram language_code to supported kk/ru/en locales", () => {
    expect(normalizeLocale("kk-KZ")).toBe("kk");
    expect(normalizeLocale("kz")).toBe("kk");
    expect(normalizeLocale("en-US")).toBe("en");
    expect(normalizeLocale("ru")).toBe("ru");
    expect(normalizeLocale("fr")).toBe("ru");
  });
});
