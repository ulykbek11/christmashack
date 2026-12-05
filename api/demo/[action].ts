import { assertMethod, handler, httpError, readBody } from "../../server/http.js";
import { playoutDemo, seedDemo } from "../../server/demo.js";
import { admin, requireUser } from "../../server/supabase.js";

// One function for /api/demo/seed and /api/demo/playout (Vercel Hobby allows 12 functions per deployment).
export default handler(async (req, res) => {
  assertMethod(req, ["POST"]);
  const action = String(req.query.action ?? "");
  if (action === "seed") {
    const user = await requireUser(req);
    const result = await seedDemo(admin(), user.id);
    res.status(200).json(result);
    return;
  }
  if (action === "playout") {
    const user = await requireUser(req);
    const body = readBody<{ groupId?: string }>(req);
    if (!body.groupId) throw httpError(400, "Нет группы");
    await playoutDemo(admin(), user.id, body.groupId);
    res.status(200).json({ ok: true });
    return;
  }
  throw httpError(404, "Нет такого действия");
});
