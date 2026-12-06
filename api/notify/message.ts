import { assertMethod, handler, httpError, readBody } from "../../server/http.js";
import { notifyAssignmentStatus, notifyJoinedGroup, notifyNewMessage } from "../../server/notify.js";
import { uploadGiftPhoto } from "../../server/storage.js";
import { admin, requireUser } from "../../server/supabase.js";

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
    const uploaded = await uploadGiftPhoto(admin(), user.id, body.assignmentId, body.dataUrl);
    res.status(200).json({ ok: true, url: uploaded.signedUrl, path: uploaded.path });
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
