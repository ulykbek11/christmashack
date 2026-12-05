import { assertMethod, handler, queryParam } from "../../../server/http";
import { performDraw } from "../../../server/draw-service";
import { admin, requireUser } from "../../../server/supabase";

export default handler(async (req, res) => {
  assertMethod(req, ["POST"]);
  const user = await requireUser(req);
  const groupId = queryParam(req, "groupId");
  const payload = await performDraw(admin(), groupId, user.id);
  res.status(200).json(payload);
});
