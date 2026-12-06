import { dateLocaleTag, pluralizeLocale, type Locale } from "../../shared/i18n";
import { sanitizeDisplayName } from "../../shared/names";

export function formatKzt(value: number, locale: Locale = "ru"): string {
  return `${new Intl.NumberFormat(dateLocaleTag(locale)).format(value)} ₸`;
}

export function formatDay(iso: string, locale: Locale = "ru"): string {
  const [year, month, day] = iso.slice(0, 10).split("-").map(Number);
  return new Intl.DateTimeFormat(dateLocaleTag(locale), {
    day: "numeric",
    month: "long",
    timeZone: "Asia/Almaty",
  }).format(new Date(Date.UTC(year, (month || 1) - 1, day || 1, 5)));
}

export function pluralize(
  n: number,
  one: string,
  few: string,
  many: string,
  locale: Locale = "ru",
  kkWord?: string,
  enPair?: [string, string],
): string {
  return pluralizeLocale(locale, n, {
    ru: [one, few, many],
    kk: kkWord ?? many,
    en: enPair ?? [one, many],
  });
}

export function safeName(name?: string | null, fallbackId?: string | number | null, locale: Locale = "ru"): string {
  return sanitizeDisplayName(name, null, fallbackId, locale);
}

export function todayAlmaty(): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Almaty" }).format(new Date());
}

export function shiftDays(days: number): string {
  const now = new Date();
  const local = new Date(now.getTime() + 5 * 60 * 60 * 1000);
  local.setUTCDate(local.getUTCDate() + days);
  return local.toISOString().slice(0, 10);
}

export function giftDefault(): string {
  const year = Number(todayAlmaty().slice(0, 4));
  const end = `${year}-12-31`;
  return todayAlmaty() <= end ? end : `${year + 1}-12-31`;
}

export function statusLabel(status: string, locale: Locale = "ru"): string {
  if (locale === "kk") {
    if (status === "drawn") return "Жеребе өтті";
    if (status === "revealed") return "Жұптар ашылды";
    return "Жиналу жүріп жатыр";
  }
  if (locale === "en") {
    if (status === "drawn") return "Drawn";
    if (status === "revealed") return "Revealed";
    return "Gathering";
  }
  if (status === "drawn") return "Жеребьёвка прошла";
  if (status === "revealed") return "Пары раскрыты";
  return "Идёт набор";
}

export function inviteLinks(code: string): { telegram: string; web: string } {
  const bot = (import.meta.env.VITE_BOT_USERNAME || "santahackathonbot").replace(/^@/, "");
  return {
    telegram: `https://t.me/${bot}?startapp=${code}`,
    web: `${window.location.origin}/join/${code}`,
  };
}

export function readStartParam(): string | null {
  const fromApp = window.Telegram?.WebApp?.initDataUnsafe?.start_param;
  if (fromApp) return fromApp;
  const url = new URL(window.location.href);
  return url.searchParams.get("tgWebAppStartParam") || url.searchParams.get("startapp");
}

export const PENDING_JOIN = "santa.pendingJoin";
