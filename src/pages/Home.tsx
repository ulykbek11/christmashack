import { useCallback, useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { api } from "../lib/api";
import { useAuth } from "../lib/auth";
import { formatDay, formatKzt, PENDING_JOIN, safeName, statusLabel } from "../lib/format";
import { supabase, withRetry } from "../lib/supabase";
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

function readArchived(userId: string | undefined): string[] {
  if (!userId) return [];
  try {
    const raw = localStorage.getItem(`santa.archived.${userId}`);
    const parsed = raw ? (JSON.parse(raw) as unknown) : [];
    return Array.isArray(parsed) ? parsed.filter((x): x is string => typeof x === "string") : [];
  } catch {
    return [];
  }
}

export function HomePage() {
  const { session, profile } = useAuth();
  const userId = session?.user.id;
  const navigate = useNavigate();
  const [groups, setGroups] = useState<GroupCard[]>([]);
  const [archivedIds, setArchivedIds] = useState<string[]>(() => readArchived(userId));
  const [loading, setLoading] = useState(true);
  const [code, setCode] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    setArchivedIds(readArchived(userId));
  }, [userId]);

  const load = useCallback(async () => {
    if (!supabase || !userId) return;
    setError(null);
    const { data, error: queryError } = await withRetry(() =>
      supabase!
        .from("groups")
        .select("id, name, budget_kzt, gift_date, status")
        .order("created_at", { ascending: false }),
    );
    setLoading(false);
    if (queryError) setError(queryError.message);
    else setGroups((data ?? []) as GroupCard[]);
  }, [userId]);

  useEffect(() => {
    const pending = localStorage.getItem(PENDING_JOIN);
    if (pending && supabase && userId) {
      supabase.rpc("join_group", { p_code: pending }).then(({ data, error: joinError }) => {
        localStorage.removeItem(PENDING_JOIN);
        if (!joinError && data) {
          api("/api/notify/message", { kind: "joined", groupId: data }).catch(() => undefined);
          navigate(`/g/${data}`, { replace: true });
        } else {
          void load();
        }
      });
      return;
    }
    void load();
  }, [navigate, load, userId]);

  useEffect(() => {
    const onFocus = () => {
      if (document.visibilityState === "visible") void load();
    };
    window.addEventListener("focus", onFocus);
    document.addEventListener("visibilitychange", onFocus);
    return () => {
      window.removeEventListener("focus", onFocus);
      document.removeEventListener("visibilitychange", onFocus);
    };
  }, [load]);

  function toggleArchive(groupId: string) {
    if (!userId) return;
    setArchivedIds((prev) => {
      const next = prev.includes(groupId) ? prev.filter((id) => id !== groupId) : [...prev, groupId];
      localStorage.setItem(`santa.archived.${userId}`, JSON.stringify(next));
      return next;
    });
  }

  async function joinCode() {
    if (!supabase) return;
    setBusy(true);
    setError(null);
    const { data, error: joinError } = await withRetry(() => supabase!.rpc("join_group", { p_code: code.trim() }));
    setBusy(false);
    if (joinError) setError(joinError.message);
    else {
      api("/api/notify/message", { kind: "joined", groupId: data }).catch(() => undefined);
      navigate(`/g/${data}`);
    }
  }

  const rawFirst = profile?.display_name ? safeName(profile.display_name, userId).split(" ")[0] : "";
  const firstName = rawFirst && rawFirst !== "Участник" ? rawFirst : "";

  const archivedSet = new Set(archivedIds);
  const activeGroups = groups.filter((g) => !archivedSet.has(g.id));
  const archivedGroups = groups.filter((g) => archivedSet.has(g.id));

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

      {error ? (
        <div className="banner">
          <div>{error}</div>
          <button type="button" className="linkish" style={{ padding: "4px 0 0" }} onClick={() => void load()}>
            Повторить загрузку
          </button>
        </div>
      ) : null}

      <div style={{ marginTop: 20 }}>
        <div className="between" style={{ marginBottom: 10 }}>
          <span className="eyebrow">Мои группы · {activeGroups.length}</span>
        </div>

        <div className="stack">
          {loading ? (
            <div className="card-soft">
              <p className="muted-light" style={{ margin: 0 }}>Загружаем ваши группы…</p>
            </div>
          ) : null}

          {!loading && activeGroups.map((group) => (
            <div key={group.id} className="card" style={{ padding: "18px 20px" }}>
              <Link to={`/g/${group.id}`} style={{ display: "block", textDecoration: "none" }}>
                <div className="between">
                  <strong style={{ fontSize: 16 }}>{group.name}</strong>
                  <span className={statusClass(group.status)}>{statusLabel(group.status)}</span>
                </div>
                <p className="muted" style={{ marginTop: 6 }}>
                  Бюджет {formatKzt(group.budget_kzt)} · вручение {formatDay(group.gift_date)}
                </p>
              </Link>
              <div style={{ marginTop: 8, textAlign: "right" }}>
                <button
                  type="button"
                  className="linkish"
                  style={{ fontSize: 12, color: "var(--ink-soft)", padding: 0 }}
                  onClick={() => toggleArchive(group.id)}
                >
                  Скрыть в архив
                </button>
              </div>
            </div>
          ))}

          {!loading && !error && activeGroups.length === 0 ? (
            <div className="card-soft" style={{ textAlign: "center" }}>
              <p style={{ margin: "0 0 4px", fontWeight: 600 }}>Пока нет активных групп</p>
              <p className="muted-light" style={{ margin: 0 }}>
                Создайте новую группу или введите код приглашения выше.
              </p>
            </div>
          ) : null}

          {!loading && archivedGroups.length > 0 ? (
            <details className="card-soft" style={{ marginTop: 8 }}>
              <summary style={{ cursor: "pointer", fontWeight: 600, fontSize: 14 }}>
                Архив и скрытые ({archivedGroups.length})
              </summary>
              <div className="stack" style={{ marginTop: 12 }}>
                {archivedGroups.map((group) => (
                  <div key={group.id} className="between" style={{ paddingTop: 8, borderTop: "1px solid rgba(255,255,255,0.12)" }}>
                    <Link to={`/g/${group.id}`} style={{ textDecoration: "none", flex: 1 }}>
                      <div style={{ fontWeight: 600, fontSize: 14.5 }}>{group.name}</div>
                      <div className="muted-light" style={{ fontSize: 12.5 }}>{statusLabel(group.status)}</div>
                    </Link>
                    <button type="button" className="linkish" style={{ fontSize: 12.5 }} onClick={() => toggleArchive(group.id)}>
                      Вернуть
                    </button>
                  </div>
                ))}
              </div>
            </details>
          ) : null}
        </div>
      </div>
    </main>
  );
}
