import { assertMethod, handler, httpError, queryParam, readBody } from "../../../server/http.js";
import { buildStoryServer, getFairInfo, getSantaMeta, performDraw, revealGroupEarly } from "../../../server/draw-service.js";
import { admin, requireUser } from "../../../server/supabase.js";

export default handler(async (req, res) => {
  assertMethod(req, ["POST"]);
  const body = readBody<{ action?: string; token?: string }>(req);

  if (body.action === "public_story") {
    if (!body.token) throw httpError(400, "Нет токена истории");
    const story = await buildStoryServer(admin(), { publicToken: body.token });
    res.status(200).json(story);
    return;
  }

  const user = await requireUser(req);
  const groupId = queryParam(req, "groupId");

  if (body.action === "fair") {
    const info = await getFairInfo(admin(), groupId, user.id);
    res.status(200).json(info);
    return;
  }

  if (body.action === "santa_meta") {
    const meta = await getSantaMeta(admin(), groupId, user.id);
    res.status(200).json(meta);
    return;
  }

  if (body.action === "reveal") {
    const result = await revealGroupEarly(admin(), groupId, user.id);
    res.status(200).json(result);
    return;
  }

  if (body.action === "story") {
    const story = await buildStoryServer(admin(), { groupId, actorId: user.id });
    res.status(200).json(story);
    return;
  }

  const payload = await performDraw(admin(), groupId, user.id);
  res.status(200).json(payload);
});
