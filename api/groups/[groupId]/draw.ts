import { assertMethod, handler, httpError, queryParam, readBody } from "../../../server/http.js";
import {
  getMyDelivery,
  getRecipientDelivery,
  markGiftShipped,
  saveMyDelivery,
  searchPickupPoints,
} from "../../../server/delivery.js";
import {
  buildStoryServer,
  createGroupServer,
  getFairInfo,
  getSantaMeta,
  joinGroupServer,
  performDraw,
  revealGroup,
  sendChatMessageServer,
  setAssignmentStatusServer,
} from "../../../server/draw-service.js";
import {
  createGroupPool,
  deleteGroupPool,
  leaveGroupPool,
  listGroupPools,
  pledgeGroupPool,
  setPoolContributionStatus,
  toggleGroupPoolClosed,
} from "../../../server/pool.js";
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
    query?: string;
    city?: string;
    pickupPoint?: string;
    courierNote?: string;
    contactPhone?: string;
    hidePhone?: boolean;
    lat?: number | null;
    lon?: number | null;
    dgisId?: string | null;
    trackingCode?: string;
    poolId?: string;
    title?: string;
    targetAmountKzt?: number;
    amountKzt?: number;
    note?: string;
    targetUserId?: string;
    status?: "pledged" | "paid";
    isClosed?: boolean;
    name?: string;
    budgetKzt?: number;
    drawAt?: string | null;
    giftDate?: string;
    wishlistDeadline?: string | null;
  }>(req);

  if (body.action === "public_story") {
    if (!body.token) throw httpError(400, "Нет токена истории");
    const story = await buildStoryServer(admin(), { publicToken: body.token });
    res.status(200).json(story);
    return;
  }

  const user = await requireUser(req);

  if (body.action === "create_group") {
    const created = await createGroupServer(admin(), user.id, {
      name: body.name,
      budgetKzt: body.budgetKzt,
      drawAt: body.drawAt,
      giftDate: body.giftDate,
      wishlistDeadline: body.wishlistDeadline,
    });
    res.status(200).json(created);
    return;
  }

  const groupId = queryParam(req, "groupId");

  if (body.action === "dgis_search") {
    const result = await searchPickupPoints(body.query ?? "", body.city);
    res.status(200).json({ ok: true, ...result });
    return;
  }

  if (body.action === "delivery_mine_get") {
    const delivery = await getMyDelivery(admin(), groupId, user.id);
    res.status(200).json({ ok: true, delivery });
    return;
  }

  if (body.action === "delivery_mine_save") {
    const delivery = await saveMyDelivery(admin(), groupId, user.id, {
      city: body.city,
      pickupPoint: body.pickupPoint,
      courierNote: body.courierNote,
      contactPhone: body.contactPhone,
      hidePhone: body.hidePhone,
      lat: body.lat,
      lon: body.lon,
      dgisId: body.dgisId,
    });
    res.status(200).json({ ok: true, delivery });
    return;
  }

  if (body.action === "delivery_recipient_get") {
    const delivery = await getRecipientDelivery(admin(), groupId, user.id);
    res.status(200).json({ ok: true, delivery });
    return;
  }

  if (body.action === "delivery_ship") {
    if (!body.assignmentId) throw httpError(400, "Не указана пара");
    const shipped = await markGiftShipped(admin(), groupId, user.id, body.assignmentId, body.trackingCode ?? "");
    res.status(200).json(shipped);
    return;
  }

  if (body.action === "pool_list") {
    const pools = await listGroupPools(admin(), groupId, user.id);
    res.status(200).json({ ok: true, pools });
    return;
  }

  if (body.action === "pool_create") {
    const pools = await createGroupPool(admin(), groupId, user.id, {
      title: body.title,
      targetAmountKzt: body.targetAmountKzt,
      note: body.note,
    });
    res.status(200).json({ ok: true, pools });
    return;
  }

  if (body.action === "pool_pledge") {
    if (!body.poolId) throw httpError(400, "Не указана складчина");
    const pools = await pledgeGroupPool(admin(), groupId, user.id, body.poolId, Number(body.amountKzt ?? 0));
    res.status(200).json({ ok: true, pools });
    return;
  }

  if (body.action === "pool_status") {
    if (!body.poolId || !body.targetUserId || !body.status) throw httpError(400, "Неверные параметры");
    const pools = await setPoolContributionStatus(admin(), groupId, user.id, body.poolId, body.targetUserId, body.status);
    res.status(200).json({ ok: true, pools });
    return;
  }

  if (body.action === "pool_leave") {
    if (!body.poolId) throw httpError(400, "Не указана складчина");
    const pools = await leaveGroupPool(admin(), groupId, user.id, body.poolId);
    res.status(200).json({ ok: true, pools });
    return;
  }

  if (body.action === "pool_toggle") {
    if (!body.poolId) throw httpError(400, "Не указана складчина");
    const pools = await toggleGroupPoolClosed(admin(), groupId, user.id, body.poolId, Boolean(body.isClosed));
    res.status(200).json({ ok: true, pools });
    return;
  }

  if (body.action === "pool_delete") {
    if (!body.poolId) throw httpError(400, "Не указана складчина");
    const pools = await deleteGroupPool(admin(), groupId, user.id, body.poolId);
    res.status(200).json({ ok: true, pools });
    return;
  }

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
