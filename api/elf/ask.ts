import { assertMethod, handler, httpError, readBody } from "../../server/http";
import { askElf } from "../../server/elf";
import { admin, requireUser } from "../../server/supabase";

export default handler(async (req, res) => {
  assertMethod(req, ["POST"]);
  const user = await requireUser(req);
  const body = readBody<{ assignmentId?: string; question?: string }>(req);
  if (!body.assignmentId || !body.question) throw httpError(400, "Нужны вопрос и чат");
  const result = await askElf(admin(), user.id, body.assignmentId, body.question);
  res.status(200).json(result);
});
