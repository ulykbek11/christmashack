import { FormEvent, useState } from "react";
import { useNavigate } from "react-router-dom";
import { formatKzt, giftDefault, shiftDays } from "../lib/format";
import { supabase } from "../lib/supabase";
import { GiftDivider, Holly, IconGift, Top } from "../components/ui";

const CHIPS = [5000, 10000, 15000, 20000];

export function NewGroupPage() {
  const navigate = useNavigate();
  const [name, setName] = useState("");
  const [budget, setBudget] = useState(10000);
  const [drawDate, setDrawDate] = useState(shiftDays(1));
  const [giftDate, setGiftDate] = useState(giftDefault());
  const [datesOpen, setDatesOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (!supabase) return;
    setBusy(true);
    setError(null);
    const { data, error: createError } = await supabase.rpc("create_group", {
      p_name: name.trim(),
      p_budget_kzt: budget,
      p_draw_at: `${drawDate}T09:00:00+05:00`,
      p_gift_date: giftDate,
      p_wishlist_deadline: drawDate,
    });
    setBusy(false);
    if (createError) setError(createError.message);
    else navigate(`/g/${data}`, { replace: true });
  }

  return (
    <main className="screen">
      <Top title="Новая группа" back />

      <form onSubmit={submit} className="card card-snow" style={{ marginTop: 8 }}>
        <Holly className="holly-tl" />
        <Holly className="holly-br" />
        <GiftDivider />

        <h1 className="display" style={{ fontSize: 30, margin: "4px 0 6px", textAlign: "center" }}>
          Создаём обмен
        </h1>
        <p className="muted" style={{ textAlign: "center", margin: 0 }}>
          Придумайте название и бюджет — на следующем шаге сразу получите ссылку для друзей.
        </p>

        <div className="subpanel">
          <label className="field" style={{ marginTop: 0 }}>
            <span>Название группы</span>
            <input
              required
              minLength={2}
              maxLength={80}
              autoFocus
              value={name}
              onChange={(event) => setName(event.target.value)}
              placeholder="Например: Друзья, Семья или Офис"
            />
          </label>

          <div className="field">
            <span>Бюджет на подарок · <strong>{formatKzt(budget)}</strong></span>
            <div className="chips">
              {CHIPS.map((value) => (
                <button key={value} type="button" className={budget === value ? "chip on" : "chip"} onClick={() => setBudget(value)}>
                  {formatKzt(value)}
                </button>
              ))}
            </div>
            <input
              type="number"
              min={100}
              step={500}
              value={budget}
              onChange={(event) => setBudget(Number(event.target.value))}
              aria-label="Свой бюджет"
            />
          </div>

          <div className="details-box" style={{ background: "#ffffff" }}>
            <div className="between">
              <div>
                <div style={{ fontSize: 13.5, fontWeight: 700 }}>Даты уже выбраны</div>
                <div className="muted" style={{ marginTop: 2 }}>
                  Жеребьёвка {drawDate.split("-").reverse().join(".")} · вручение {giftDate.split("-").reverse().join(".")}
                </div>
              </div>
              <button type="button" className="linkish" onClick={() => setDatesOpen((open) => !open)}>
                {datesOpen ? "Готово" : "Изменить"}
              </button>
            </div>
            {datesOpen ? (
              <div style={{ marginTop: 8 }}>
                <label className="field">
                  <span>Дата автожеребьёвки</span>
                  <input type="date" required value={drawDate} onChange={(event) => setDrawDate(event.target.value)} />
                </label>
                <label className="field">
                  <span>Дата вручения подарков</span>
                  <input type="date" required value={giftDate} onChange={(event) => setGiftDate(event.target.value)} />
                </label>
              </div>
            ) : null}
          </div>
        </div>

        {error ? <div className="banner">{error}</div> : null}

        <button className="btn btn-gold" style={{ marginTop: 16 }} disabled={busy} type="submit">
          <IconGift size={19} />
          {busy ? "Создаём группу…" : "Создать и пригласить друзей →"}
        </button>
      </form>
    </main>
  );
}
