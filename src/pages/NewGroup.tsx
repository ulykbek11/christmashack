import { FormEvent, useState } from "react";
import { useNavigate } from "react-router-dom";
import { formatKzt, giftDefault, shiftDays } from "../lib/format";
import { supabase } from "../lib/supabase";
import { Top } from "../components/ui";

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
      <p className="eyebrow">Шаг один</p>
      <h1 className="display" style={{ fontSize: 44, marginTop: 4 }}>Как назовём?</h1>
      <form onSubmit={submit}>
        <label className="field">
          <span>Название</span>
          <input required minLength={2} maxLength={80} autoFocus value={name} onChange={(event) => setName(event.target.value)} placeholder="Офис на Достык" />
        </label>
        <div className="field">
          <span>Бюджет · {formatKzt(budget)}</span>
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
        <p className="muted">
          Жеребьёвка {drawDate.split("-").reverse().join(".")}, вручение {giftDate.split("-").reverse().join(".")}.{" "}
          <button type="button" className="linkish" onClick={() => setDatesOpen((open) => !open)}>
            {datesOpen ? "Скрыть даты" : "Изменить даты"}
          </button>
        </p>
        {datesOpen ? (
          <div className="card">
            <label className="field" style={{ marginTop: 0 }}>
              <span>Дата жеребьёвки</span>
              <input type="date" required value={drawDate} onChange={(event) => setDrawDate(event.target.value)} />
            </label>
            <label className="field">
              <span>Дата вручения</span>
              <input type="date" required value={giftDate} onChange={(event) => setGiftDate(event.target.value)} />
            </label>
          </div>
        ) : null}
        {error ? <div className="banner" style={{ marginTop: 12 }}>{error}</div> : null}
        <button className="btn btn-gold" style={{ marginTop: 16 }} disabled={busy} type="submit">
          {busy ? "Создаём…" : "Создать группу"}
        </button>
      </form>
    </main>
  );
}
