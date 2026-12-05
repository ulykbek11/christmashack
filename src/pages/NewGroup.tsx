import { FormEvent, useState } from "react";
import { useNavigate } from "react-router-dom";
import { formatKzt, giftDefault, shiftDays } from "../lib/format";
import { supabase } from "../lib/supabase";
import { Gift3D, GiftDivider, Top } from "../components/ui";

const CHIPS = [5000, 10000, 15000, 20000];

export function NewGroupPage() {
  const navigate = useNavigate();
  const [name, setName] = useState("");
  const [budgetText, setBudgetText] = useState("10000");
  const [drawDate, setDrawDate] = useState(shiftDays(1));
  const [giftDate, setGiftDate] = useState(giftDefault());
  const [datesOpen, setDatesOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const parsedBudget = Number(budgetText.replace(/\s+/g, ""));
  const validBudget = Number.isInteger(parsedBudget) && parsedBudget >= 100 && parsedBudget <= 100000000;

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (!supabase) return;
    if (!validBudget) {
      setError("Укажите бюджет от 100 ₸ (целым числом)");
      return;
    }
    setBusy(true);
    setError(null);
    const { data, error: createError } = await supabase.rpc("create_group", {
      p_name: name.trim(),
      p_budget_kzt: parsedBudget,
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

      <form onSubmit={submit} className="card" style={{ marginTop: 8 }}>
        <GiftDivider />

        <h1 className="display" style={{ fontSize: 30, margin: "4px 0 6px", textAlign: "center" }}>
          Новая группа
        </h1>
        <p className="muted" style={{ textAlign: "center", margin: 0 }}>
          Укажите название и бюджет, затем получите ссылку-приглашение.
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
              placeholder="Например: Друзья или Офис"
            />
          </label>

          <div className="field">
            <span>Бюджет · <strong>{validBudget ? formatKzt(parsedBudget) : "введите сумму"}</strong></span>
            <div className="chips">
              {CHIPS.map((value) => (
                <button
                  key={value}
                  type="button"
                  className={parsedBudget === value ? "chip on" : "chip"}
                  onClick={() => setBudgetText(String(value))}
                >
                  {formatKzt(value)}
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
              placeholder="Любая сумма в тенге, от 100"
              aria-label="Свой бюджет в тенге"
            />
          </div>

          <div className="details-box" style={{ background: "#ffffff" }}>
            <div className="between">
              <div>
                <div style={{ fontSize: 13.5, fontWeight: 600 }}>Даты обмена</div>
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
          <Gift3D size={20} />
          {busy ? "Создаём группу…" : "Создать группу →"}
        </button>
      </form>
    </main>
  );
}
