import type { SupabaseClient } from "@supabase/supabase-js";
import { httpError } from "./http.js";

export const GIFT_PHOTO_BUCKET = "gift-photos";
const MAX_BYTES = 2_500_000;
const SIGNED_URL_TTL_SEC = 60 * 60;

function detectImageMagic(buffer: Buffer): "jpg" | "png" | "webp" | null {
  if (buffer.byteLength >= 3 && buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
    return "jpg";
  }
  if (
    buffer.byteLength >= 8 &&
    buffer[0] === 0x89 &&
    buffer[1] === 0x50 &&
    buffer[2] === 0x4e &&
    buffer[3] === 0x47 &&
    buffer[4] === 0x0d &&
    buffer[5] === 0x0a &&
    buffer[6] === 0x1a &&
    buffer[7] === 0x0a
  ) {
    return "png";
  }
  if (
    buffer.byteLength >= 12 &&
    buffer.toString("ascii", 0, 4) === "RIFF" &&
    buffer.toString("ascii", 8, 12) === "WEBP"
  ) {
    return "webp";
  }
  return null;
}

export function normalizeGiftPhotoObjectPath(raw: string | null | undefined): string | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  const bucketMatch = trimmed.match(/\/storage\/v1\/object\/(?:public|sign)\/gift-photos\/([^?]+)/i);
  if (bucketMatch?.[1]) return decodeURIComponent(bucketMatch[1]);
  if (/^https?:\/\//i.test(trimmed)) return null;
  return trimmed.replace(/^\/+/, "");
}

export async function ensurePrivateGiftBucket(db: SupabaseClient): Promise<void> {
  const options = {
    public: false,
    fileSizeLimit: MAX_BYTES + 121_440,
    allowedMimeTypes: ["image/jpeg", "image/png", "image/webp"],
  };
  const { error } = await db.storage.createBucket(GIFT_PHOTO_BUCKET, options);
  if (error) {
    await db.storage.updateBucket(GIFT_PHOTO_BUCKET, options).catch(() => undefined);
  }
}

export async function uploadGiftPhoto(
  db: SupabaseClient,
  actorId: string,
  assignmentId: string,
  dataUrl: string,
): Promise<{ path: string; signedUrl: string }> {
  const match = dataUrl.match(/^data:image\/(jpeg|jpg|png|webp);base64,([A-Za-z0-9+/=]+)$/i);
  if (!match) throw httpError(400, "Поддерживаются фото JPG, PNG или WebP");

  const buffer = Buffer.from(match[2], "base64");
  if (buffer.byteLength === 0 || buffer.byteLength > MAX_BYTES) {
    throw httpError(400, "Размер фото не должен превышать 2.5 МБ");
  }

  const magicExt = detectImageMagic(buffer);
  if (!magicExt) {
    throw httpError(400, "Содержимое файла не соответствует JPG, PNG или WebP");
  }
  const declared = match[1].toLowerCase() === "jpeg" ? "jpg" : match[1].toLowerCase();
  if (declared !== magicExt) {
    throw httpError(400, "MIME-тип фото не совпадает с содержимым файла");
  }

  const { data: assignment } = await db
    .from("assignments")
    .select("id, group_id, recipient_id, thanks_photo_path")
    .eq("id", assignmentId)
    .maybeSingle();
  if (!assignment || assignment.recipient_id !== actorId) {
    throw httpError(403, "Загрузить фото может только получатель подарка");
  }

  await ensurePrivateGiftBucket(db);

  const objectPath = `${assignment.group_id}/${assignment.id}-${Date.now()}.${magicExt}`;
  const contentType = magicExt === "jpg" ? "image/jpeg" : `image/${magicExt}`;
  const { error: uploadError } = await db.storage
    .from(GIFT_PHOTO_BUCKET)
    .upload(objectPath, buffer, { contentType, upsert: false });
  if (uploadError) throw httpError(500, "Не удалось загрузить фото подарка");

  const prevPath = normalizeGiftPhotoObjectPath(assignment.thanks_photo_path as string | null);
  const { error: saveError } = await db
    .from("assignments")
    .update({ thanks_photo_path: objectPath })
    .eq("id", assignment.id);
  if (saveError) {
    await db.storage.from(GIFT_PHOTO_BUCKET).remove([objectPath]).catch(() => undefined);
    throw httpError(500, "Не удалось сохранить фото");
  }

  if (prevPath && prevPath !== objectPath) {
    await db.storage.from(GIFT_PHOTO_BUCKET).remove([prevPath]).catch(() => undefined);
  }

  const { data: signed, error: signError } = await db.storage
    .from(GIFT_PHOTO_BUCKET)
    .createSignedUrl(objectPath, SIGNED_URL_TTL_SEC);
  if (signError || !signed?.signedUrl) {
    throw httpError(500, "Фото сохранено, но не удалось выдать временную ссылку");
  }

  return { path: objectPath, signedUrl: signed.signedUrl };
}

export async function resolveGiftPhotoUrl(
  db: SupabaseClient,
  storedValue: string | null | undefined,
): Promise<string | null> {
  if (!storedValue) return null;
  const objectPath = normalizeGiftPhotoObjectPath(storedValue);
  if (!objectPath) {
    return /^https?:\/\//i.test(storedValue.trim()) ? storedValue.trim() : null;
  }
  const { data } = await db.storage.from(GIFT_PHOTO_BUCKET).createSignedUrl(objectPath, SIGNED_URL_TTL_SEC);
  return data?.signedUrl ?? null;
}

export async function collectUserGiftPhotoPaths(db: SupabaseClient, userId: string): Promise<string[]> {
  const [{ data: recRows }, { data: giverRows }] = await Promise.all([
    db.from("assignments").select("thanks_photo_path").eq("recipient_id", userId).not("thanks_photo_path", "is", null),
    db.from("assignments").select("gift_photo_path").eq("giver_id", userId).not("gift_photo_path", "is", null),
  ]);
  const paths = new Set<string>();
  for (const r of recRows ?? []) {
    const p = normalizeGiftPhotoObjectPath(r.thanks_photo_path as string | null);
    if (p) paths.add(p);
  }
  for (const r of giverRows ?? []) {
    const p = normalizeGiftPhotoObjectPath(r.gift_photo_path as string | null);
    if (p) paths.add(p);
  }
  return [...paths];
}

export async function deleteGiftPhotos(db: SupabaseClient, paths: string[]): Promise<void> {
  if (!paths.length) return;
  await db.storage.from(GIFT_PHOTO_BUCKET).remove(paths).catch(() => undefined);
}
