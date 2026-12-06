export type Locale = "ru" | "kk" | "en";

export function normalizeLocale(raw?: string | null): Locale {
  if (!raw) return "ru";
  const lower = raw.trim().toLowerCase();
  if (lower === "kk" || lower === "kz" || lower.startsWith("kk-") || lower.startsWith("kk_")) return "kk";
  if (lower === "en" || lower.startsWith("en-") || lower.startsWith("en_")) return "en";
  return "ru";
}

export function dateLocaleTag(locale: Locale): string {
  if (locale === "kk") return "kk-KZ";
  if (locale === "en") return "en-US";
  return "ru-RU";
}

export function pluralizeRu(n: number, one: string, few: string, many: string): string {
  const abs = Math.abs(Math.trunc(n));
  const mod100 = abs % 100;
  const mod10 = abs % 10;
  if (mod100 >= 11 && mod100 <= 19) return many;
  if (mod10 === 1) return one;
  if (mod10 >= 2 && mod10 <= 4) return few;
  return many;
}

export function pluralizeLocale(
  locale: Locale,
  n: number,
  forms: { ru: [string, string, string]; kk: string; en: [string, string] },
): string {
  if (locale === "kk") return forms.kk;
  if (locale === "en") return Math.abs(Math.trunc(n)) === 1 ? forms.en[0] : forms.en[1];
  return pluralizeRu(n, forms.ru[0], forms.ru[1], forms.ru[2]);
}

export function participantBaseWord(locale: Locale): string {
  if (locale === "kk") return "Қатысушы";
  if (locale === "en") return "Participant";
  return "Участник";
}
