export type MoneyCurrency = "KZT" | "RUB" | "USD" | "EUR" | "UNKNOWN";

export function toKzt(amount: number, currency: MoneyCurrency, rubPerKztRate: number): number | null {
  if (!Number.isFinite(amount) || amount <= 0) return null;
  if (currency === "KZT") return Math.round(amount);
  if (currency === "RUB") {
    if (!Number.isFinite(rubPerKztRate) || rubPerKztRate <= 0) return null;
    return Math.round(amount * rubPerKztRate);
  }
  return null;
}

export function detectCurrency(raw: string | null | undefined, fallback: MoneyCurrency = "UNKNOWN"): MoneyCurrency {
  if (!raw) return fallback;
  const value = raw.toUpperCase();
  if (value.includes("KZT") || value.includes("₸") || value.includes("ТГ") || value.includes("ТЕНГ")) return "KZT";
  if (value.includes("RUB") || value.includes("₽") || value.includes("РУБ")) return "RUB";
  if (value.includes("USD") || value === "$") return "USD";
  if (value.includes("EUR") || value.includes("€")) return "EUR";
  return fallback;
}
