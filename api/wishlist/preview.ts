import { assertMethod, handler, httpError, readBody } from "../../server/http";
import { previewProduct } from "../../server/product";
import { requireUser } from "../../server/supabase";

export default handler(async (req, res) => {
  assertMethod(req, ["POST"]);
  await requireUser(req);
  const body = readBody<{ url?: string }>(req);
  if (!body.url) throw httpError(400, "Нет ссылки");
  const product = await previewProduct(body.url);
  res.status(200).json(product);
});
