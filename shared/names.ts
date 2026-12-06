import { participantBaseWord, type Locale } from "./i18n.js";

export function isMeaningfulName(raw?: string | null): boolean {
  if (!raw) return false;
  const trimmed = raw.trim();
  if (!trimmed) return false;
  return /[\p{L}\p{N}]/u.test(trimmed);
}

export function fallbackByOrder(orderIndex: number, locale: Locale = "ru"): string {
  const base = participantBaseWord(locale);
  const safeOrder = Math.max(1, Math.trunc(orderIndex));
  return `${base} ${safeOrder}`;
}

export function fallbackMemberName(seed?: string | number | null, locale: Locale = "ru"): string {
  const base = participantBaseWord(locale);
  if (typeof seed === "number" && Number.isInteger(seed) && seed > 0 && seed < 10000) {
    return `${base} ${seed}`;
  }
  const raw = seed != null ? String(seed).replace(/[^a-zA-Z0-9]/g, "") : "";
  const suffix = raw.slice(-4).toUpperCase();
  return suffix ? `${base} ${suffix}` : base;
}

export function sanitizeDisplayName(
  name?: string | null,
  username?: string | null,
  fallbackSeed?: string | number | null,
  locale: Locale = "ru",
): string {
  if (isMeaningfulName(name)) {
    return name!.trim().slice(0, 80);
  }
  const cleanUser = username?.trim().replace(/^@+/, "");
  if (cleanUser && isMeaningfulName(cleanUser)) {
    return `@${cleanUser}`.slice(0, 80);
  }
  return fallbackMemberName(fallbackSeed, locale);
}

export type GroupMemberNamed = {
  user_id: string;
  display_name?: string | null;
  joined_at?: string | null;
};

/**
 * Deterministic, collision-free display names scoped to a single group.
 * Members are ordered by (joined_at, user_id); unnamed members receive
 * unique sequential "Участник N" labels avoiding any collisions in the group.
 */
export function buildGroupNameMap<T extends GroupMemberNamed>(
  members: T[],
  locale: Locale = "ru",
): Map<string, string> {
  const sorted = [...members].sort((a, b) => {
    const ja = a.joined_at ?? "";
    const jb = b.joined_at ?? "";
    if (ja !== jb) return ja.localeCompare(jb);
    return a.user_id.localeCompare(b.user_id);
  });

  const used = new Set<string>();
  const resolved = new Map<string, string>();

  // Reserve all meaningful explicit names first.
  for (const member of sorted) {
    if (isMeaningfulName(member.display_name)) {
      const clean = member.display_name!.trim().slice(0, 80);
      resolved.set(member.user_id, clean);
      used.add(clean.toLowerCase());
    }
  }

  sorted.forEach((member, idx) => {
    if (resolved.has(member.user_id)) return;
    let num = idx + 1;
    let candidate = fallbackByOrder(num, locale);
    while (used.has(candidate.toLowerCase())) {
      num += 1;
      candidate = fallbackByOrder(num, locale);
    }
    used.add(candidate.toLowerCase());
    resolved.set(member.user_id, candidate);
  });

  return resolved;
}
