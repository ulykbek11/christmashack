import { FormEvent, useState } from "react";
import { useNavigate } from "react-router-dom";
import { Gift3D, GiftDivider, Top } from "../components/ui";
import { api } from "../lib/api";
import { formatKzt, giftDefault, shiftDays, todayAlmaty } from "../lib/format";
import { useI18n } from "../lib/i18n";

const CHIPS = [5000, 10000, 15000, 20000];

export function NewGroupPage() {
  const navigate = useNavigate();
  const { locale, t } = useI18n();
  const [name, setName] = useState("");
  const [budgetText, setBudgetText] = useState("10000");
  const [manualDraw, setManualDraw] = useState(false);
  const [drawDate, setDrawDate] = useState(shiftDays(1));
  const [giftDate, setGiftDate] = useState(giftDefault());
  const [datesOpen, setDatesOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const parsedBudget = Number(budgetText.replace(/\s+/g, ""));
  const validBudget = Number.isInteger(parsedBudget) && parsedBudget >= 100 && parsedBudget <= 100000000;
  const minToday = todayAlmaty();

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (!validBudget) {
      setError(t.budgetInvalid);
      return;
    }
    const cleanGiftDate = giftDate.trim();
    const cleanDrawDate = drawDate.trim();
    if (!/^\d{4}-\d{2}-\d{2}$/.test(cleanGiftDate) || (!manualDraw && !/^\d{4}-\d{2}-\d{2}$/.test(cleanDrawDate))) {
      setError(t.datesInvalid);
      return;
    }
    if (!manualDraw && cleanDrawDate > cleanGiftDate) {
      setError(t.datesInvalid);
      return;
    }

    setBusy(true);
    setError(null);
    try {
      const created = await api<{ ok: true; groupId: string }>("/api/groups/new/draw", {
        action: "create_group",
        name: name.trim(),
        budgetKzt: parsedBudget,
        drawAt: manualDraw ? null : `${cleanDrawDate}T09:00:00+05:00`,
        giftDate: cleanGiftDate,
        wishlistDeadline: manualDraw ? null : cleanDrawDate,
      });
      navigate(`/g/${created.groupId}`, { replace: true });
    } catch (err) {
      setError(err instanceof Error ? err.message : t.retry);
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="screen">
      <Top title={t.newGroupTitle} back />

      <form onSubmit={submit} className="card" style={{ marginTop: 8 }}>
        <GiftDivider />

        <h1 className="display" style={{ fontSize: 30, margin: "4px 0 6px", textAlign: "center" }}>
          {t.newGroupTitle}
        </h1>
        <p className="muted" style={{ textAlign: "center", margin: 0 }}>
          {t.newGroupDesc}
        </p>

        <div className="subpanel">
          <label className="field" style={{ marginTop: 0 }}>
            <span>{t.groupNameLabel}</span>
            <input
              required
              minLength={2}
              maxLength={80}
              autoFocus
              value={name}
              onChange={(event) => setName(event.target.value)}
              placeholder={t.groupNamePlaceholder}
            />
          </label>

          <div className="field">
            <span>{t.budgetLabel} · <strong>{validBudget ? formatKzt(parsedBudget, locale) : t.enterAmount}</strong></span>
            <div className="chips">
              {CHIPS.map((value) => (
                <button
                  key={value}
                  type="button"
                  className={parsedBudget === value ? "chip on" : "chip"}
                  onClick={() => setBudgetText(String(value))}
                >
                  {formatKzt(value, locale)}
                </button>
              ))}
            </div>
            <input
              type="text"
              inputMode="numeric"
              pattern="[0-9]*"
              required
              value={budgetText}
              onChange={(event) => {
                const digits = event.target.value.replace(/[^\d]/g, "");
                setBudgetText(digits);
              }}
              placeholder={t.budgetInputPlaceholder}
              aria-label={t.budgetInputAria}
            />
          </div>

          <div className="details-box" style={{ background: "#ffffff" }}>
            <div className="between">
              <div>
                <div style={{ fontSize: 13.5, fontWeight: 600 }}>{t.exchangeDates}</div>
                <div className="muted" style={{ marginTop: 2 }}>
                  {t.drawLabel} {manualDraw ? t.drawManual : drawDate ? drawDate.split("-").reverse().join(".") : "—"} · {t.giftLabel}{" "}
                  {giftDate ? giftDate.split("-").reverse().join(".") : "—"}
                </div>
              </div>
              <button type="button" className="linkish" onClick={() => setDatesOpen((open) => !open)}>
                {datesOpen ? t.done : t.edit}
              </button>
            </div>
            {datesOpen ? (
              <div style={{ marginTop: 8 }}>
                <label className="row" style={{ gap: 8, fontSize: 13.5, marginTop: 8, cursor: "pointer" }}>
                  <input
                    type="checkbox"
                    checked={manualDraw}
                    onChange={(event) => setManualDraw(event.target.checked)}
                    style={{ width: "auto" }}
                  />
                  <span>{t.manualDrawToggle}</span>
                </label>
                {!manualDraw ? (
                  <label className="field">
                    <span>{t.autoDrawDateLabel}</span>
                    <input
                      type="date"
                      required
                      min={minToday}
                      max={giftDate || undefined}
                      value={drawDate}
                      onChange={(event) => setDrawDate(event.target.value)}
                    />
                  </label>
                ) : null}
                <label className="field">
                  <span>{t.giftDateLabel}</span>
                  <input
                    type="date"
                    required
                    min={minToday}
                    value={giftDate}
                    onChange={(event) => setGiftDate(event.target.value)}
                  />
                </label>
              </div>
            ) : null}
          </div>
        </div>

        {error ? <div className="banner">{error}</div> : null}

        <button className="btn btn-gold" style={{ marginTop: 16 }} disabled={busy} type="submit">
          <Gift3D size={20} />
          {busy ? t.creatingGroup : t.createGroupArrow}
        </button>
      </form>
    </main>
  );
}
