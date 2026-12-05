import { assertMethod, bearer, handler } from "../../server/http.js";
import { deleteAccount } from "../../server/account.js";
import { requireUser } from "../../server/supabase.js";

export default handler(async (req, res) => {
  assertMethod(req, ["POST"]);
  const user = await requireUser(req);
  await deleteAccount(bearer(req), user);
  res.status(200).json({ ok: true });
});
