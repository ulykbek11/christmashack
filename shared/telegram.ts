import { createHmac, timingSafeEqual } from "node:crypto";
import { isMeaningfulName, sanitizeDisplayName } from "./names.js";

export {
  buildGroupNameMap,
  fallbackByOrder,
  fallbackMemberName,
  isMeaningfulName,
  sanitizeDisplayName,
} from "./names.js";

export type TelegramWebAppUser = {
  id: number;
  first_name?: string;
  last_name?: string;
  username?: string;
  photo_url?: string;
  language_code?: string;
};

export type VerifiedTelegramAuth = {
  user: TelegramWebAppUser;
  authDate: number;
  startParam: string | null;
};

const DEFAULT_MAX_AGE_SEC = 60 * 60 * 12;

/**
 * Verify Telegram Mini App initData.
 * Spec: secret_key = HMAC_SHA256(key="WebAppData", msg=bot_token)
 *       hash = hex(HMAC_SHA256(key=secret_key, msg=data_check_string))
 * data_check_string is `key=value` lines sorted by key, excluding hash.
 * Never trust a user id that did not pass this check.
 */
export function verifyTelegramInitData(
  initData: string,
  botToken: string,
  nowSec: number = Math.floor(Date.now() / 1000),
  maxAgeSec: number = DEFAULT_MAX_AGE_SEC,
): VerifiedTelegramAuth | null {
  if (!initData || !botToken) return null;

  const pairs = new Map<string, string>();
  for (const part of initData.split("&")) {
    if (!part) continue;
    const eq = part.indexOf("=");
    if (eq <= 0) continue;
    const key = decodeURIComponent(part.slice(0, eq));
    const value = decodeURIComponent(part.slice(eq + 1).replace(/\+/g, " "));
    pairs.set(key, value);
  }

  const hash = pairs.get("hash");
  if (!hash || !/^[0-9a-f]+$/i.test(hash)) return null;
  pairs.delete("hash");

  const dataCheckString = [...pairs.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([key, value]) => `${key}=${value}`)
    .join("\n");

  const secretKey = createHmac("sha256", "WebAppData").update(botToken).digest();
  const computed = createHmac("sha256", secretKey).update(dataCheckString).digest("hex");

  const left = Buffer.from(computed, "hex");
  const right = Buffer.from(hash, "hex");
  if (left.length === 0 || left.length !== right.length || !timingSafeEqual(left, right)) return null;

  const authDate = Number(pairs.get("auth_date"));
  if (!Number.isFinite(authDate) || authDate <= 0) return null;
  if (nowSec - authDate > maxAgeSec || authDate > nowSec + 60) return null;

  const rawUser = pairs.get("user");
  if (!rawUser) return null;
  let user: TelegramWebAppUser;
  try {
    user = JSON.parse(rawUser) as TelegramWebAppUser;
  } catch {
    return null;
  }
  if (!user || typeof user.id !== "number" || !Number.isFinite(user.id)) return null;

  const startParam = pairs.get("start_param") ?? null;
  return { user, authDate, startParam };
}

export function telegramDisplayName(user: TelegramWebAppUser): string {
  const full = [user.first_name, user.last_name].filter((part) => isMeaningfulName(part)).join(" ").trim();
  return sanitizeDisplayName(full || null, user.username, user.id);
}
