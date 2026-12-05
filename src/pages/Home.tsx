import { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { useAuth } from "../lib/auth";
import { api } from "../lib/api";
import { formatDay, formatKzt, PENDING_JOIN, statusLabel } from "../lib/format";
import { supabase } from "../lib/supabase";
import { EnvelopeArt, IconGift, IconSparkles, Sprig, Top } from "../components/ui";

type GroupCard = {
  id: string;
  name: string;
  budget_kzt: number;
  gift_date: string;
  status: string;
  is_demo: boolean;
};

function statusClass(status: string): string {
  if (status === "drawn") return "status-pill status-drawn";
  if (status === "revealed") return "status-pill status-revealed";
  return "status-pill status-gathering";
}

export function HomePage() {
  const { profile } = useAuth();
  const navigate = useNavigate();
  const [groups, setGroups] = useState<GroupCard[]>([]);
  const [code, setCode] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function load() {
    if (!supabase) return;
    const { data, error: queryError } = await supabase
      .from("groups")
      .select("id, name, budget_kzt, gift_date, status, is_demo")
      .order("created_at", { ascending: false });
    if (queryError) setError(queryError.message);
    else setGroups((data ?? []) as GroupCard[]);
  }

  useEffect(() => {
    const pending = localStorage.getItem(PENDING_JOIN);
    if (pending && supabase) {
      supabase.rpc("join_group", { p_code: pending }).then(({ data, error: joinError }) => {
        if (!joinError && data) {
          localStorage.removeItem(PENDING_JOIN);
          navigate(`/g/${data}`, { replace: true });
        } else {
          load();
        }
      });
      return;
    }
    load();
  }, [navigate]);

  async function joinCode() {
    if (!supabase) return;
    setBusy(true);
    setError(null);
    const { data, error: joinError } = await supabase.rpc("join_group", { p_code: code.trim() });
    setBusy(false);
    if (joinError) setError(joinError.message);
    else navigate(`/g/${data}`);
  }

  async function demo() {
    setBusy(true);
    setError(null);
    try {
      const result = await api<{ groupId: string }>("/api/demo/seed", {});
      navigate(`/g/${result.groupId}`);
    } catch (demoError) {
      setError(demoError instanceof Error ? demoError.message : "Не получилось открыть пример");
      setBusy(false);
    }
  }

  const firstName = profile?.display_name.split(" ")[0];

  return (
    <main className="screen">
      <Top title="Тайный Санта" />

      <section className="hero-panel">
        <div className="between" style={{ alignItems: "flex-start" }}>
          <div>
            <span className="eyebrow">Новогодний обмен</span>
            <h1 className="display" style={{ fontSize: 32, margin: "6px 0 6px" }}>
              {firstName ? `Привет, ${firstName}!` : "Кому дарим в этом году?"}
            </h1>
            <p className="muted-light" style={{ margin: 0 }}>
              Создайте группу, соберите вишлисты и проведите честную жеребьёвку. Чужие пары не увидит никто.
            </p>
          </div>
          <Sprig size={52} />
        </div>

        <Link to="/new" className="btn btn-gold" style={{ marginTop: 16 }}>
          <IconGift />
          Создать новую группу
        </Link>

        <button type="button" className="btn btn-ghost" style={{ marginTop: 8 }} disabled={busy} onClick={demo}>
          <IconSparkles />
          {busy ? "Создаём пример…" : "Открыть демо-группу (6 чел.)"}
        </button>
      </section>

      {error ? <div className="banner">{error}</div> : null}

      <section className="card" style={{ marginTop: 14 }}>
        <strong style={{ fontSize: 15 }}>Уже есть код приглашения?</strong>
        <p className="muted">Введите 8-значный код от организатора, чтобы сразу попасть в группу.</p>
        <div className="row" style={{ marginTop: 10 }}>
          <div className="field" style={{ flex: 1, marginTop: 0 }}>
            <input
              value={code}
              onChange={(event) => setCode(event.target.value.toUpperCase())}
              placeholder="Например, AB12CD34"
              autoCapitalize="characters"
            />
          </div>
          <button
            type="button"
            className="btn btn-pine"
            style={{ width: "auto", minWidth: 104 }}
            disabled={busy || code.trim().length < 4}
            onClick={joinCode}
          >
            Войти
          </button>
        </div>
      </section>

      <div style={{ marginTop: 20 }}>
        <div className="between" style={{ marginBottom: 10 }}>
          <span className="eyebrow">Мои группы · {groups.length}</span>
        </div>

        <div className="stack">
          {groups.map((group) => (
            <Link key={group.id} to={`/g/${group.id}`} className="card" style={{ display: "block", textDecoration: "none" }}>
              <div className="between">
                <strong style={{ fontSize: 16.5 }}>{group.name}</strong>
                <span className={statusClass(group.status)}>{statusLabel(group.status)}</span>
              </div>
              <p className="muted" style={{ marginTop: 6 }}>
                Бюджет {formatKzt(group.budget_kzt)} · вручение {formatDay(group.gift_date)}
              </p>
            </Link>
          ))}

          {groups.length === 0 ? (
            <div className="card-soft" style={{ textAlign: "center", padding: "26px 18px" }}>
              <EnvelopeArt />
              <p style={{ margin: "10px 0 4px", fontWeight: 600 }}>Пока нет ни одной группы</p>
              <p className="muted-light" style={{ margin: 0 }}>
                Нажмите «Создать новую группу» или откройте демо-группу сверху, чтобы сразу всё посмотреть.
              </p>
            </div>
          ) : null}
        </div>
      </div>
    </main>
  );
}
