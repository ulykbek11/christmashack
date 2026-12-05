import { assertMethod, handler, httpError } from "../../server/http";
import { setupTelegram } from "../../server/telegram-setup";

export default handler(async (req, res) => {
  assertMethod(req, ["POST"]);
  const secret = process.env.SETUP_SECRET;
  const header = req.headers.authorization;
  if (!secret || header !== `Bearer ${secret}`) throw httpError(401, "unauthorized");
  const result = await setupTelegram();
  res.status(200).json(result);
});
