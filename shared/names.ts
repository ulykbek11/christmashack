export function isMeaningfulName(raw?: string | null): boolean {
  if (!raw) return false;
  const trimmed = raw.trim();
  if (!trimmed) return false;
  return /[\p{L}\p{N}]/u.test(trimmed);
}

export function fallbackMemberName(seed?: string | number | null): string {
  const raw = seed != null ? String(seed).replace(/[^a-zA-Z0-9]/g, "") : "";
  const suffix = raw.slice(-4).toUpperCase();
  return suffix ? `Участник ${suffix}` : "Участник";
}

export function sanitizeDisplayName(
  name?: string | null,
  username?: string | null,
  fallbackSeed?: string | number | null,
): string {
  if (isMeaningfulName(name)) {
    return name!.trim().slice(0, 80);
  }
  const cleanUser = username?.trim().replace(/^@+/, "");
  if (cleanUser && isMeaningfulName(cleanUser)) {
    return `@${cleanUser}`.slice(0, 80);
  }
  return fallbackMemberName(fallbackSeed);
}
