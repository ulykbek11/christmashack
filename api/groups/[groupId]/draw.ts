import { assertMethod, handler, httpError, queryParam, readBody } from "../../../server/http.js";
import {
  buildStoryServer,
  getFairInfo,
  getSantaMeta,
  joinGroupServer,
  performDraw,
  revealGroup,
  sendChatMessageServer,
  setAssignmentStatusServer,
} from "../../../server/draw-service.js";
import { uploadGiftPhoto } from "../../../server/storage.js";
import { admin, requireUser } from "../../../server/supabase.js";

export default handler(async (req, res) => {
  assertMethod(req, ["POST"]);
  const body = readBody<{
    action?: string;
    token?: string;
    early?: boolean;
    assignmentId?: string;
    body?: string;
    value?: boolean;
    thanksText?: string;
    code?: string;
    dataUrl?: string;
  }>(req);

  if (body.action === "public_story") {
    if (!body.token) throw httpError(400, "Нет токена истории");
    const story = await buildStoryServer(admin(), { publicToken: body.token });
    res.status(200).json(story);
    return;
  }

  const user = await requireUser(req);
  const groupId = queryParam(req, "groupId");

  if (body.action === "join_group") {
    if (!body.code) throw httpError(400, "Введите код приглашения");
    const joined = await joinGroupServer(admin(), user.id, body.code);
    res.status(200).json(joined);
    return;
  }

  if (body.action === "send_message") {
    if (!body.assignmentId || !body.body) throw httpError(400, "Нет текста сообщения");
    const msg = await sendChatMessageServer(admin(), user.id, body.assignmentId, body.body);
    res.status(200).json(msg);
    return;
  }

  if (body.action === "set_bought" || body.action === "set_received") {
    if (!body.assignmentId || typeof body.value !== "boolean") throw httpError(400, "Неверные параметры");
    const kind = body.action === "set_bought" ? "bought" : "received";
    const result = await setAssignmentStatusServer(admin(), user.id, body.assignmentId, kind, body.value, body.thanksText);
    res.status(200).json(result);
    return;
  }

  if (body.action === "thanks_photo") {
    if (!body.assignmentId || !body.dataUrl) throw httpError(400, "Нужно фото и пара");
    const uploaded = await uploadGiftPhoto(admin(), user.id, body.assignmentId, body.dataUrl);
    res.status(200).json({ ok: true, url: uploaded.signedUrl, path: uploaded.path });
    return;
  }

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
    const result = await revealGroup(admin(), groupId, user.id, Boolean(body.early));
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
