import type { SupabaseClient } from "@supabase/supabase-js";
import { httpError } from "./http.js";
import { notifyShipment } from "./notify.js";

export type PickupSuggestion = {
  id: string;
  name: string;
  address: string;
  city: string;
  lat: number | null;
  lon: number | null;
};

export type SelfDelivery = {
  city: string;
  pickupPoint: string;
  courierNote: string;
  contactPhone: string;
  hidePhone: boolean;
  lat: number | null;
  lon: number | null;
  dgisId: string | null;
  trackingCode: string | null;
  shippedAt: string | null;
};

export type RecipientDelivery = {
  assignmentId: string;
  hasAddress: boolean;
  city: string;
  pickupPoint: string;
  courierNote: string;
  hidePhone: boolean;
  contactPhone: string | null;
  lat: number | null;
  lon: number | null;
  dgisId: string | null;
  trackingCode: string | null;
  shippedAt: string | null;
};

function dgisApiKey(): string | null {
  const raw = process.env.DGIS_API_KEY?.trim() || process.env.TWOGIS_API_KEY?.trim();
  return raw || null;
}

const PVZ_KEYWORDS = /(постамат|postomat|пвз|пункт выдачи|kaspi|сдэк|cdek|wildberries|ozon|яндекс|kazpost|қазпошта)/i;

async function fetch2GisItems(query: string, apiKey: string): Promise<PickupSuggestion[]> {
  const params = new URLSearchParams({
    q: query,
    fields: "items.point,items.address_name,items.full_address_name,items.address_comment,items.name",
    page_size: "6",
    key: apiKey,
  });
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 4500);
  try {
    const res = await fetch(`https://catalog.api.2gis.com/3.0/items?${params.toString()}`, {
      signal: controller.signal,
    });
    if (!res.ok) return [];
    const data = (await res.json()) as {
      result?: {
        items?: {
          id?: string;
          name?: string;
          address_name?: string;
          full_address_name?: string;
          full_name?: string;
          address_comment?: string;
          point?: { lat?: number; lon?: number };
        }[];
      };
    };
    const items = data.result?.items ?? [];
    return items
      .filter((item) => item.id && (item.name || item.address_name || item.full_address_name))
      .map((item) => {
        const fullAddr = item.full_address_name || item.full_name || item.address_name || "";
        const city = fullAddr.includes(",") ? fullAddr.split(",")[0].trim() : "";
        const street = item.address_name || fullAddr;
        const comment = item.address_comment ? ` (${item.address_comment})` : "";
        const title = item.name ? `${item.name} — ${street}${comment}` : `${street}${comment}`;
        return {
          id: String(item.id),
          name: title.slice(0, 220),
          address: (fullAddr || street).slice(0, 260),
          city: city.slice(0, 100),
          lat: typeof item.point?.lat === "number" ? item.point.lat : null,
          lon: typeof item.point?.lon === "number" ? item.point.lon : null,
        };
      });
  } catch {
    return [];
  } finally {
    clearTimeout(timer);
  }
}

export async function searchPickupPoints(
  query: string,
  city?: string,
): Promise<{ configured: boolean; items: PickupSuggestion[] }> {
  const apiKey = dgisApiKey();
  if (!apiKey) return { configured: false, items: [] };

  const clean = query.trim().slice(0, 120);
  const cleanCity = (city ?? "").trim().slice(0, 60);
  if (clean.length < 2) return { configured: true, items: [] };

  const base = cleanCity && !clean.toLowerCase().includes(cleanCity.toLowerCase()) ? `${cleanCity} ${clean}` : clean;
  if (PVZ_KEYWORDS.test(base)) {
    const items = await fetch2GisItems(base, apiKey);
    return { configured: true, items };
  }

  const enriched = await fetch2GisItems(`${base} постамат пункт выдачи`, apiKey);
  if (enriched.length > 0) return { configured: true, items: enriched };

  const fallback = await fetch2GisItems(base, apiKey);
  return { configured: true, items: fallback };
}

async function assertMember(db: SupabaseClient, groupId: string, actorId: string): Promise<void> {
  const { data } = await db
    .from("group_members")
    .select("user_id")
    .eq("group_id", groupId)
    .eq("user_id", actorId)
    .maybeSingle();
  if (!data) throw httpError(403, "Нет доступа к группе");
}

export async function getMyDelivery(db: SupabaseClient, groupId: string, actorId: string): Promise<SelfDelivery> {
  await assertMember(db, groupId, actorId);
  const [{ data: pref }, { data: assignment }] = await Promise.all([
    db
      .from("group_delivery_preferences")
      .select("city, pickup_point, courier_note, contact_phone, hide_phone, lat, lon, dgis_id")
      .eq("group_id", groupId)
      .eq("user_id", actorId)
      .maybeSingle(),
    db
      .from("assignments")
      .select("tracking_code, shipped_at")
      .eq("group_id", groupId)
      .eq("recipient_id", actorId)
      .maybeSingle(),
  ]);

  return {
    city: (pref?.city as string | null) ?? "",
    pickupPoint: (pref?.pickup_point as string | null) ?? "",
    courierNote: (pref?.courier_note as string | null) ?? "",
    contactPhone: (pref?.contact_phone as string | null) ?? "",
    hidePhone: pref?.hide_phone === undefined || pref?.hide_phone === null ? true : Boolean(pref.hide_phone),
    lat: typeof pref?.lat === "number" ? pref.lat : null,
    lon: typeof pref?.lon === "number" ? pref.lon : null,
    dgisId: (pref?.dgis_id as string | null) ?? null,
    trackingCode: (assignment?.tracking_code as string | null) ?? null,
    shippedAt: (assignment?.shipped_at as string | null) ?? null,
  };
}

export async function saveMyDelivery(
  db: SupabaseClient,
  groupId: string,
  actorId: string,
  input: {
    city?: string;
    pickupPoint?: string;
    courierNote?: string;
    contactPhone?: string;
    hidePhone?: boolean;
    lat?: number | null;
    lon?: number | null;
    dgisId?: string | null;
  },
): Promise<SelfDelivery> {
  await assertMember(db, groupId, actorId);
  const city = (input.city ?? "").trim().slice(0, 120);
  const pickupPoint = (input.pickupPoint ?? "").trim().slice(0, 300);
  const courierNote = (input.courierNote ?? "").trim().slice(0, 300);
  const contactPhone = (input.contactPhone ?? "").trim().slice(0, 40);
  const hidePhone = input.hidePhone === undefined ? true : Boolean(input.hidePhone);
  const lat = typeof input.lat === "number" && Number.isFinite(input.lat) ? input.lat : null;
  const lon = typeof input.lon === "number" && Number.isFinite(input.lon) ? input.lon : null;
  const dgisId = input.dgisId ? String(input.dgisId).trim().slice(0, 80) : null;

  const { error } = await db.from("group_delivery_preferences").upsert(
    {
      group_id: groupId,
      user_id: actorId,
      city,
      pickup_point: pickupPoint,
      courier_note: courierNote,
      contact_phone: contactPhone,
      hide_phone: hidePhone,
      lat,
      lon,
      dgis_id: dgisId,
    },
    { onConflict: "group_id,user_id" },
  );
  if (error) throw httpError(500, "Не удалось сохранить данные доставки");

  return getMyDelivery(db, groupId, actorId);
}

export async function getRecipientDelivery(
  db: SupabaseClient,
  groupId: string,
  actorId: string,
): Promise<RecipientDelivery | null> {
  await assertMember(db, groupId, actorId);
  const { data: assignment } = await db
    .from("assignments")
    .select("id, recipient_id, tracking_code, shipped_at")
    .eq("group_id", groupId)
    .eq("giver_id", actorId)
    .maybeSingle();
  if (!assignment) return null;

  const { data: pref } = await db
    .from("group_delivery_preferences")
    .select("city, pickup_point, courier_note, contact_phone, hide_phone, lat, lon, dgis_id")
    .eq("group_id", groupId)
    .eq("user_id", assignment.recipient_id)
    .maybeSingle();

  const city = ((pref?.city as string | null) ?? "").trim();
  const pickupPoint = ((pref?.pickup_point as string | null) ?? "").trim();
  const hidePhone = pref?.hide_phone === undefined || pref?.hide_phone === null ? true : Boolean(pref.hide_phone);
  const rawPhone = ((pref?.contact_phone as string | null) ?? "").trim();

  return {
    assignmentId: assignment.id as string,
    hasAddress: Boolean(city || pickupPoint),
    city,
    pickupPoint,
    courierNote: ((pref?.courier_note as string | null) ?? "").trim(),
    hidePhone,
    contactPhone: hidePhone ? null : rawPhone || null,
    lat: typeof pref?.lat === "number" ? pref.lat : null,
    lon: typeof pref?.lon === "number" ? pref.lon : null,
    dgisId: (pref?.dgis_id as string | null) ?? null,
    trackingCode: (assignment.tracking_code as string | null) ?? null,
    shippedAt: (assignment.shipped_at as string | null) ?? null,
  };
}

export async function markGiftShipped(
  db: SupabaseClient,
  groupId: string,
  actorId: string,
  assignmentId: string,
  trackingCode: string,
): Promise<{ ok: true; trackingCode: string | null; shippedAt: string }> {
  await assertMember(db, groupId, actorId);
  const cleanTracking = trackingCode.trim().slice(0, 200) || null;

  const { data: assignment } = await db
    .from("assignments")
    .select("id, group_id, giver_id, bought_at")
    .eq("id", assignmentId)
    .maybeSingle();
  if (!assignment || assignment.group_id !== groupId) throw httpError(404, "Пара не найдена");
  if (assignment.giver_id !== actorId) throw httpError(403, "Отметить отправку может только даритель");

  const now = new Date().toISOString();
  const { error } = await db
    .from("assignments")
    .update({
      tracking_code: cleanTracking,
      shipped_at: now,
      bought_at: (assignment.bought_at as string | null) || now,
    })
    .eq("id", assignmentId);
  if (error) throw httpError(500, "Не удалось сохранить отправку");

  await notifyShipment(db, assignmentId, actorId, cleanTracking).catch((err) => {
    console.error("shipped notify", err instanceof Error ? err.message : "error");
  });

  return { ok: true, trackingCode: cleanTracking, shippedAt: now };
}
