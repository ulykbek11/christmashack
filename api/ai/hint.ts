import { assertMethod, handler, httpError, readBody } from "../../server/http.js";
import { giftHints } from "../../server/hints.js";
import { admin, requireUser } from "../../server/supabase.js";

export default handler(async (req, res) => {
  assertMethod(req, ["POST"]);
  const user = await requireUser(req);
  const body = readBody<{ groupId?: string }>(req);
  if (!body.groupId) throw httpError(400, "Нет группы");
  const result = await giftHints(admin(), user.id, body.groupId);
  res.status(200).json(result);
});
