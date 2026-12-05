import { assertMethod, handler, httpError, readBody } from "../../server/http";
import { notifyNewMessage } from "../../server/notify";
import { admin, requireUser } from "../../server/supabase";

export default handler(async (req, res) => {
  assertMethod(req, ["POST"]);
  const user = await requireUser(req);
  const body = readBody<{ messageId?: string }>(req);
  if (!body.messageId) throw httpError(400, "Нет сообщения");
  await notifyNewMessage(admin(), body.messageId, user.id);
  res.status(200).json({ ok: true });
});
