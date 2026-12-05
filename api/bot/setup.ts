import { assertMethod, handler, httpError } from "../../server/http.js";
import { setupTelegram } from "../../server/telegram-setup.js";

export default handler(async (req, res) => {
  assertMethod(req, ["POST"]);
  const secret = process.env.SETUP_SECRET?.trim();
  const header = req.headers.authorization?.trim();
  if (!secret || header !== `Bearer ${secret}`) throw httpError(401, "unauthorized");
  const result = await setupTelegram();
  res.status(200).json(result);
});
