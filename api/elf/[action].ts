import { assertMethod, handler, httpError, readBody } from "../../server/http.js";
import { answerElf, askElf } from "../../server/elf.js";
import { admin, requireUser } from "../../server/supabase.js";

// One function for /api/elf/ask and /api/elf/answer (Vercel Hobby allows 12 functions per deployment).
export default handler(async (req, res) => {
  assertMethod(req, ["POST"]);
  const action = String(req.query.action ?? "");
  if (action === "ask") {
    const user = await requireUser(req);
    const body = readBody<{ assignmentId?: string; question?: string }>(req);
    if (!body.assignmentId || !body.question) throw httpError(400, "Нужны вопрос и чат");
    const result = await askElf(admin(), user.id, body.assignmentId, body.question);
    res.status(200).json(result);
    return;
  }
  if (action === "answer") {
    const user = await requireUser(req);
    const body = readBody<{ questionId?: string; answer?: string }>(req);
    if (!body.questionId || !body.answer) throw httpError(400, "Нужны вопрос и ответ");
    await answerElf(admin(), user.id, body.questionId, body.answer);
    res.status(200).json({ ok: true });
    return;
  }
  throw httpError(404, "Нет такого действия");
});
