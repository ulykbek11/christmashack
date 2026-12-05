import { assertMethod, handler, httpError, readBody } from "../../server/http";
import { playoutDemo } from "../../server/demo";
import { admin, requireUser } from "../../server/supabase";

export default handler(async (req, res) => {
  assertMethod(req, ["POST"]);
  const user = await requireUser(req);
  const body = readBody<{ groupId?: string }>(req);
  if (!body.groupId) throw httpError(400, "Нет группы");
  await playoutDemo(admin(), user.id, body.groupId);
  res.status(200).json({ ok: true });
});
