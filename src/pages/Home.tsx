import { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { useAuth } from "../lib/auth";
import { api } from "../lib/api";
import { formatDay, formatKzt, PENDING_JOIN, statusLabel } from "../lib/format";
import { supabase } from "../lib/supabase";
import { EnvelopeArt, Top } from "../components/ui";

type GroupCard = {
  id: string;
  name: string;
  budget_kzt: number;
  gift_date: string;
  status: string;
  is_demo: boolean;
};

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

  const hour = new Intl.DateTimeFormat("ru-RU", { hour: "numeric", timeZone: "Asia/Almaty", hour12: false }).format(new Date());
  const hello = Number(hour) < 12 ? "Доброе утро" : Number(hour) < 18 ? "Добрый день" : "Добрый вечер";

  return (
    <main className="screen">
      <Top title="Группы" />
      <p className="eyebrow">{hello}{profile ? `, ${profile.display_name.split(" ")[0]}` : ""}</p>
      <h1 className="display" style={{ fontSize: 46, margin: "4px 0 14px" }}>Кому дарим в этом году?</h1>
      {error ? <div className="banner">{error}</div> : null}

      <Link to="/new" className="btn btn-gold" style={{ display: "grid", placeItems: "center", textDecoration: "none" }}>
        Создать группу
      </Link>

      <div className="card" style={{ marginTop: 12 }}>
        <label className="field" style={{ marginTop: 0 }}>
          <span>Код приглашения</span>
          <input value={code} onChange={(event) => setCode(event.target.value.toUpperCase())} placeholder="AB12CD34" autoCapitalize="characters" />
        </label>
        <button type="button" className="btn btn-ghost" style={{ marginTop: 10 }} disabled={busy || code.trim().length < 4} onClick={joinCode}>
          Вступить
        </button>
      </div>

      <button type="button" className="linkish" style={{ marginTop: 16 }} disabled={busy} onClick={demo}>
        {busy ? "Открываем…" : "Пример группы"}
      </button>
      <div className="stack" style={{ marginTop: 20 }}>
        {groups.map((group) => (
          <Link key={group.id} to={`/g/${group.id}`} className="card" style={{ display: "block", textDecoration: "none" }}>
            <div className="between">
              <strong>{group.name}</strong>
              <span className="eyebrow">{statusLabel(group.status)}</span>
            </div>
            <p className="muted" style={{ marginBottom: 0 }}>
              {formatKzt(group.budget_kzt)} · вручение {formatDay(group.gift_date)}
            </p>
          </Link>
        ))}
        {groups.length === 0 ? (
          <div className="empty">
            <EnvelopeArt />
            <p>Здесь будут ваши группы.</p>
          </div>
        ) : null}
      </div>
    </main>
  );
}
