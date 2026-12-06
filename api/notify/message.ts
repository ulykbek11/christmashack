import { assertMethod, handler, httpError, readBody } from "../../server/http.js";
import { notifyAssignmentStatus, notifyJoinedGroup, notifyNewMessage } from "../../server/notify.js";
import { admin, requireUser } from "../../server/supabase.js";

const BUCKET = "gift-photos";

export default handler(async (req, res) => {
  assertMethod(req, ["POST"]);
  const user = await requireUser(req);
  const body = readBody<{
    messageId?: string;
    kind?: "bought" | "received" | "joined" | "thanks_photo";
    assignmentId?: string;
    groupId?: string;
    dataUrl?: string;
  }>(req);

  if (body.kind === "thanks_photo") {
    if (!body.assignmentId || !body.dataUrl) throw httpError(400, "Нужно фото и пара");
    const match = body.dataUrl.match(/^data:image\/(jpeg|jpg|png|webp);base64,([A-Za-z0-9+/=]+)$/i);
    if (!match) throw httpError(400, "Поддерживаются фото JPG, PNG или WebP");

    const ext = match[1].toLowerCase() === "jpeg" ? "jpg" : match[1].toLowerCase();
    const contentType = ext === "jpg" ? "image/jpeg" : `image/${ext}`;
    const buffer = Buffer.from(match[2], "base64");
    if (buffer.byteLength === 0 || buffer.byteLength > 2_500_000) {
      throw httpError(400, "Размер фото не должен превышать 2.5 МБ");
    }

    const db = admin();
    const { data: assignment } = await db
      .from("assignments")
      .select("id, group_id, recipient_id")
      .eq("id", body.assignmentId)
      .maybeSingle();
    if (!assignment || assignment.recipient_id !== user.id) {
      throw httpError(403, "Загрузить фото может только получатель подарка");
    }

    await db.storage.createBucket(BUCKET, { public: true, fileSizeLimit: 4_000_000 }).catch(() => undefined);
    const objectPath = `${assignment.group_id}/${assignment.id}-${Date.now()}.${ext}`;
    const { error: uploadError } = await db.storage
      .from(BUCKET)
      .upload(objectPath, buffer, { contentType, upsert: true });
    if (uploadError) throw httpError(500, "Не удалось загрузить фото подарка");

    const { data: pub } = db.storage.from(BUCKET).getPublicUrl(objectPath);
    const photoUrl = pub.publicUrl;
    const { error: saveError } = await db
      .from("assignments")
      .update({ thanks_photo_path: photoUrl })
      .eq("id", assignment.id);
    if (saveError) throw httpError(500, "Не удалось сохранить ссылку на фото");

    res.status(200).json({ ok: true, url: photoUrl });
    return;
  }

  if (body.kind === "bought" || body.kind === "received") {
    if (!body.assignmentId) throw httpError(400, "Нет пары");
    await notifyAssignmentStatus(admin(), body.assignmentId, user.id, body.kind);
    res.status(200).json({ ok: true });
    return;
  }

  if (body.kind === "joined") {
    if (!body.groupId) throw httpError(400, "Нет группы");
    await notifyJoinedGroup(admin(), body.groupId, user.id);
    res.status(200).json({ ok: true });
    return;
  }

  if (!body.messageId) throw httpError(400, "Нет сообщения");
  await notifyNewMessage(admin(), body.messageId, user.id);
  res.status(200).json({ ok: true });
});
