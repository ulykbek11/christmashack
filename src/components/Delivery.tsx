import { FormEvent, useEffect, useState } from "react";
import { api } from "../lib/api";
import { useI18n } from "../lib/i18n";
import { useToast } from "./ui";

export type PickupSuggestion = {
  id: string;
  name: string;
  address: string;
  city: string;
  lat: number | null;
  lon: number | null;
};

type SelfDelivery = {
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

type RecipientDelivery = {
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

function dgisPointHref(city: string, pickupPoint: string, lat: number | null, lon: number | null): string {
  if (typeof lat === "number" && typeof lon === "number") {
    return `https://2gis.kz/geo/${lon},${lat}`;
  }
  const query = [city, pickupPoint].filter(Boolean).join(" ").trim();
  return `https://2gis.kz/search/${encodeURIComponent(query || "Постамат")}`;
}

export function SantaDeliveryBox({ groupId }: { groupId: string }) {
  const { t } = useI18n();
  const toast = useToast();
  const [city, setCity] = useState("");
  const [pickupPoint, setPickupPoint] = useState("");
  const [courierNote, setCourierNote] = useState("");
  const [contactPhone, setContactPhone] = useState("");
  const [hidePhone, setHidePhone] = useState(true);
  const [lat, setLat] = useState<number | null>(null);
  const [lon, setLon] = useState<number | null>(null);
  const [dgisId, setDgisId] = useState<string | null>(null);
  const [trackingCode, setTrackingCode] = useState<string | null>(null);
  const [shippedAt, setShippedAt] = useState<string | null>(null);

  const [dgisQuery, setDgisQuery] = useState("");
  const [searching, setSearching] = useState(false);
  const [suggestions, setSuggestions] = useState<PickupSuggestion[]>([]);
  const [dgisStatus, setDgisStatus] = useState<string | null>(null);

  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancel = false;
    api<{ ok: true; delivery: SelfDelivery }>(`/api/groups/${groupId}/draw`, { action: "delivery_mine_get" })
      .then((res) => {
        if (cancel) return;
        const d = res.delivery;
        setCity(d.city);
        setPickupPoint(d.pickupPoint);
        setCourierNote(d.courierNote);
        setContactPhone(d.contactPhone);
        setHidePhone(d.hidePhone);
        setLat(d.lat);
        setLon(d.lon);
        setDgisId(d.dgisId);
        setTrackingCode(d.trackingCode);
        setShippedAt(d.shippedAt);
      })
      .catch(() => {
        // Keep form empty if delivery has not been configured yet
      });
    return () => {
      cancel = true;
    };
  }, [groupId]);

  async function search2Gis() {
    if (dgisQuery.trim().length < 2) return;
    setSearching(true);
    setDgisStatus(null);
    try {
      const res = await api<{ ok: true; configured: boolean; items: PickupSuggestion[] }>(`/api/groups/${groupId}/draw`, {
        action: "dgis_search",
        query: dgisQuery,
        city,
      });
      setSuggestions(res.items);
      if (!res.configured) setDgisStatus(t.dgisNotConfigured);
      else if (res.items.length === 0) setDgisStatus(t.dgisNoMatches);
    } catch {
      setDgisStatus(t.dgisNoMatches);
    } finally {
      setSearching(false);
    }
  }

  function applySuggestion(item: PickupSuggestion) {
    if (item.city) setCity(item.city);
    setPickupPoint(item.name);
    setLat(item.lat);
    setLon(item.lon);
    setDgisId(item.id);
    setSuggestions([]);
    setDgisStatus(null);
  }

  async function save(event: FormEvent) {
    event.preventDefault();
    setSaving(true);
    setError(null);
    try {
      const res = await api<{ ok: true; delivery: SelfDelivery }>(`/api/groups/${groupId}/draw`, {
        action: "delivery_mine_save",
        city,
        pickupPoint,
        courierNote,
        contactPhone,
        hidePhone,
        lat,
        lon,
        dgisId,
      });
      const d = res.delivery;
      setCity(d.city);
      setPickupPoint(d.pickupPoint);
      setCourierNote(d.courierNote);
      setContactPhone(d.contactPhone);
      setHidePhone(d.hidePhone);
      toast(t.deliverySavedToast);
    } catch (err) {
      setError(err instanceof Error ? err.message : t.retry);
    } finally {
      setSaving(false);
    }
  }

  const hasSavedAddress = Boolean(city.trim() || pickupPoint.trim());
  const badgeText = shippedAt ? t.deliveryMineBadgeShipped : hasSavedAddress ? t.deliveryMineBadgeSet : "";

  return (
    <>
      {shippedAt ? (
        <div className="ok" style={{ marginTop: 10 }}>
          <div>{t.santaShippedBanner}</div>
          {trackingCode ? <div style={{ marginTop: 4, fontWeight: 700 }}>{t.trackingCodeText(trackingCode)}</div> : null}
        </div>
      ) : null}

      <details className="details-box">
        <summary>
          <span>{t.deliveryMineSummary}</span>
          {badgeText ? <span className="wish-tag want" style={{ marginBottom: 0 }}>{badgeText}</span> : null}
        </summary>

        <p className="muted" style={{ marginTop: 8 }}>{t.deliveryMineDesc}</p>

        <div style={{ marginTop: 10, paddingBottom: 10, borderBottom: "1px solid var(--ivory-line)" }}>
          <label className="field" style={{ marginTop: 0 }}>
            <span>{t.dgisSearchLabel}</span>
            <div className="row" style={{ gap: 8 }}>
              <input
                value={dgisQuery}
                maxLength={120}
                onChange={(e) => setDgisQuery(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    e.preventDefault();
                    void search2Gis();
                  }
                }}
                placeholder={t.dgisSearchPlaceholder}
                style={{ flex: 1 }}
              />
              <button
                type="button"
                className="btn btn-pine"
                style={{ width: "auto", padding: "0 14px" }}
                disabled={searching || dgisQuery.trim().length < 2}
                onClick={() => void search2Gis()}
              >
                {searching ? t.dgisSearching : t.dgisFindBtn}
              </button>
            </div>
          </label>

          {dgisStatus ? <p className="muted" style={{ marginTop: 6 }}>{dgisStatus}</p> : null}

          {suggestions.length > 0 ? (
            <div style={{ marginTop: 8 }}>
              <div className="muted" style={{ fontSize: 12, marginBottom: 6 }}>{t.dgisPickHint}</div>
              <div style={{ display: "grid", gap: 6 }}>
                {suggestions.map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    className="btn btn-ghost"
                    style={{ textAlign: "left", justifyContent: "flex-start", height: "auto", padding: "8px 10px", fontSize: 13 }}
                    onClick={() => applySuggestion(item)}
                  >
                    <div>
                      <div style={{ fontWeight: 600 }}>{item.name}</div>
                      {item.address ? <div className="muted" style={{ margin: 0, fontSize: 12 }}>{item.address}</div> : null}
                    </div>
                  </button>
                ))}
              </div>
            </div>
          ) : null}
        </div>

        <form onSubmit={save}>
          <label className="field">
            <span>{t.cityLabel}</span>
            <input
              value={city}
              maxLength={120}
              onChange={(e) => setCity(e.target.value)}
              placeholder={t.cityPlaceholder}
            />
          </label>

          <label className="field">
            <span>{t.pickupLabel}</span>
            <input
              value={pickupPoint}
              maxLength={300}
              onChange={(e) => {
                setPickupPoint(e.target.value);
                setDgisId(null);
                setLat(null);
                setLon(null);
              }}
              placeholder={t.pickupPlaceholder}
            />
          </label>

          <label className="field">
            <span>{t.courierNoteLabel}</span>
            <input
              value={courierNote}
              maxLength={300}
              onChange={(e) => setCourierNote(e.target.value)}
              placeholder={t.courierNotePlaceholder}
            />
          </label>

          <label className="field">
            <span>{t.deliveryPhoneLabel}</span>
            <input
              value={contactPhone}
              maxLength={40}
              onChange={(e) => setContactPhone(e.target.value)}
              placeholder={t.deliveryPhonePlaceholder}
              inputMode="tel"
            />
          </label>

          <label className="row" style={{ gap: 8, marginTop: 10, alignItems: "flex-start", cursor: "pointer" }}>
            <input
              type="checkbox"
              checked={hidePhone}
              onChange={(e) => setHidePhone(e.target.checked)}
              style={{ width: 18, height: 18, marginTop: 2, flex: "none" }}
            />
            <span style={{ fontSize: 13, color: "var(--ink-soft)" }}>{t.hidePhoneCheck}</span>
          </label>

          {error ? <p className="banner">{error}</p> : null}

          <button className="btn btn-pine" style={{ marginTop: 10 }} type="submit" disabled={saving}>
            {saving ? t.saving : t.saveDeliveryBtn}
          </button>
        </form>
      </details>
    </>
  );
}

export function RecipientDeliveryBox({
  groupId,
  assignmentId,
  onShipped,
}: {
  groupId: string;
  assignmentId: string;
  onShipped?: () => void;
}) {
  const { t } = useI18n();
  const toast = useToast();
  const [info, setInfo] = useState<RecipientDelivery | null>(null);
  const [tracking, setTracking] = useState("");
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancel = false;
    api<{ ok: true; delivery: RecipientDelivery | null }>(`/api/groups/${groupId}/draw`, {
      action: "delivery_recipient_get",
    })
      .then((res) => {
        if (cancel || !res.delivery) return;
        setInfo(res.delivery);
        setTracking(res.delivery.trackingCode ?? "");
      })
      .catch(() => {
        // Ignore transient fetch issues; panel remains available for tracking input
      });
    return () => {
      cancel = true;
    };
  }, [groupId, assignmentId]);

  async function submitShip(event: FormEvent) {
    event.preventDefault();
    setSending(true);
    setError(null);
    try {
      const res = await api<{ ok: true; trackingCode: string | null; shippedAt: string }>(`/api/groups/${groupId}/draw`, {
        action: "delivery_ship",
        assignmentId,
        trackingCode: tracking,
      });
      setInfo((prev) =>
        prev
          ? { ...prev, trackingCode: res.trackingCode, shippedAt: res.shippedAt }
          : {
              assignmentId,
              hasAddress: false,
              city: "",
              pickupPoint: "",
              courierNote: "",
              hidePhone: true,
              contactPhone: null,
              lat: null,
              lon: null,
              dgisId: null,
              trackingCode: res.trackingCode,
              shippedAt: res.shippedAt,
            },
      );
      toast(t.shippedSavedToast);
      onShipped?.();
    } catch (err) {
      setError(err instanceof Error ? err.message : t.retry);
    } finally {
      setSending(false);
    }
  }

  const badge = info?.shippedAt
    ? t.shippedDoneBadge
    : info?.hasAddress
      ? t.recipientDeliverySet
      : t.recipientDeliveryEmpty;

  return (
    <details className="details-box">
      <summary>
        <span>{t.recipientDeliverySummary}</span>
        <span className={info?.shippedAt || info?.hasAddress ? "wish-tag want" : "wish-tag price"} style={{ marginBottom: 0 }}>
          {badge}
        </span>
      </summary>

      <div style={{ marginTop: 10 }}>
        {info?.hasAddress ? (
          <div style={{ paddingBottom: 10, borderBottom: "1px solid var(--ivory-line)" }}>
            {info.city ? (
              <div style={{ fontSize: 14, fontWeight: 700 }}>{info.city}</div>
            ) : null}
            {info.pickupPoint ? (
              <div style={{ fontSize: 13.5, marginTop: 3 }}>{info.pickupPoint}</div>
            ) : null}
            {info.courierNote ? (
              <div className="muted" style={{ marginTop: 4 }}>{info.courierNote}</div>
            ) : null}
            {info.contactPhone ? (
              <div className="muted" style={{ marginTop: 4 }}>{info.contactPhone}</div>
            ) : (
              <div className="muted" style={{ marginTop: 4, fontSize: 12 }}>{t.phoneHiddenNote}</div>
            )}
            <a
              href={dgisPointHref(info.city, info.pickupPoint, info.lat, info.lon)}
              target="_blank"
              rel="noopener noreferrer"
              className="wish-link"
              style={{ marginTop: 8 }}
            >
              {t.openIn2Gis}
            </a>
          </div>
        ) : (
          <p className="muted">{t.recipientDeliveryNone}</p>
        )}

        <form onSubmit={submitShip} style={{ marginTop: 10 }}>
          <label className="field" style={{ marginTop: 0 }}>
            <span>{t.trackingInputLabel}</span>
            <input
              value={tracking}
              maxLength={200}
              onChange={(e) => setTracking(e.target.value)}
              placeholder={t.trackingInputPlaceholder}
            />
          </label>
          {error ? <p className="banner">{error}</p> : null}
          <button className="btn btn-pine" style={{ marginTop: 8 }} type="submit" disabled={sending}>
            {sending ? t.sending : t.markShippedBtn}
          </button>
        </form>
      </div>
    </details>
  );
}
