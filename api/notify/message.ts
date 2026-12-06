import { assertMethod, handler, httpError, readBody } from "../../server/http.js";
import { notifyAssignmentStatus, notifyJoinedGroup, notifyNewMessage } from "../../server/notify.js";
import { admin, requireUser } from "../../server/supabase.js";

export default handler(async (req, res) => {
  assertMethod(req, ["POST"]);
  const user = await requireUser(req);
  const body = readBody<{
    messageId?: string;
    kind?: "bought" | "received" | "joined";
    assignmentId?: string;
    groupId?: string;
  }>(req);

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
