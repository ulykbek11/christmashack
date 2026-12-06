import { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { api } from "../lib/api";
import { useAuth } from "../lib/auth";
import { formatDay, formatKzt, PENDING_JOIN, statusLabel } from "../lib/format";
import { supabase } from "../lib/supabase";
import { Gift3D, GiftDivider, SantaPeek, Top } from "../components/ui";

type GroupCard = {
  id: string;
  name: string;
  budget_kzt: number;
  gift_date: string;
  status: string;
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
      .select("id, name, budget_kzt, gift_date, status")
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
    else {
      api("/api/notify/message", { kind: "joined", groupId: data }).catch(() => undefined);
      navigate(`/g/${data}`);
    }
  }

  const firstName = profile?.display_name.split(" ")[0];

  return (
    <main className="screen">
      <Top title="Тайный Санта" />

      <div className="santa-stage" style={{ marginTop: 124 }}>
        <SantaPeek />
        <section className="card">
          <GiftDivider />

          <h1 className="display" style={{ fontSize: 30, margin: "4px 0 6px", textAlign: "center" }}>
            {firstName ? `Привет, ${firstName}` : "Тайный Санта"}
          </h1>
          <p className="muted" style={{ textAlign: "center", margin: 0 }}>
            Создайте группу, пригласите участников и проведите анонимный обмен подарками.
          </p>

          <Link to="/new" className="btn btn-gold" style={{ marginTop: 18 }}>
            <Gift3D size={20} />
            Создать группу →
          </Link>

          <div className="subpanel">
            <strong style={{ fontSize: 14 }}>Вступить по коду</strong>
            <div className="row" style={{ marginTop: 8 }}>
              <div className="field" style={{ flex: 1, marginTop: 0 }}>
                <input
                  value={code}
                  onChange={(event) => setCode(event.target.value.toUpperCase())}
                  placeholder="Код приглашения"
                  autoCapitalize="characters"
                />
              </div>
              <button
                type="button"
                className="btn btn-pine"
                style={{ width: "auto", minWidth: 96 }}
                disabled={busy || code.trim().length < 4}
                onClick={joinCode}
              >
                Войти
              </button>
            </div>
          </div>
        </section>
      </div>

      {error ? <div className="banner">{error}</div> : null}

      <div style={{ marginTop: 20 }}>
        <div className="between" style={{ marginBottom: 10 }}>
          <span className="eyebrow">Мои группы · {groups.length}</span>
        </div>

        <div className="stack">
          {groups.map((group) => (
            <Link key={group.id} to={`/g/${group.id}`} className="card" style={{ display: "block", textDecoration: "none", padding: "18px 20px" }}>
              <div className="between">
                <strong style={{ fontSize: 16 }}>{group.name}</strong>
                <span className={statusClass(group.status)}>{statusLabel(group.status)}</span>
              </div>
              <p className="muted" style={{ marginTop: 6 }}>
                Бюджет {formatKzt(group.budget_kzt)} · вручение {formatDay(group.gift_date)}
              </p>
            </Link>
          ))}

          {groups.length === 0 ? (
            <div className="card-soft" style={{ textAlign: "center" }}>
              <p style={{ margin: "0 0 4px", fontWeight: 600 }}>Пока нет групп</p>
              <p className="muted-light" style={{ margin: 0 }}>
                Создайте новую группу или введите код приглашения выше.
              </p>
            </div>
          ) : null}
        </div>
      </div>
    </main>
  );
}
