import { assertMethod, handler, httpError, readBody } from "../../server/http";
import { answerElf } from "../../server/elf";
import { admin, requireUser } from "../../server/supabase";

export default handler(async (req, res) => {
  assertMethod(req, ["POST"]);
  const user = await requireUser(req);
  const body = readBody<{ questionId?: string; answer?: string }>(req);
  if (!body.questionId || !body.answer) throw httpError(400, "Нужны вопрос и ответ");
  await answerElf(admin(), user.id, body.questionId, body.answer);
  res.status(200).json({ ok: true });
});
