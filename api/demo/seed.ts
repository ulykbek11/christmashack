import { assertMethod, handler } from "../../server/http";
import { seedDemo } from "../../server/demo";
import { admin, requireUser } from "../../server/supabase";

export default handler(async (req, res) => {
  assertMethod(req, ["POST"]);
  const user = await requireUser(req);
  const result = await seedDemo(admin(), user.id);
  res.status(200).json(result);
});
