import { useCallback, useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { api } from "../lib/api";
import { useAuth } from "../lib/auth";
import { formatDay, formatKzt, PENDING_JOIN, safeName, statusLabel } from "../lib/format";
import { useI18n } from "../lib/i18n";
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

export function HomePage() {
  const { session, profile } = useAuth();
  const { locale, t } = useI18n();
  const userId = session?.user.id;
  const navigate = useNavigate();
  const [groups, setGroups] = useState<GroupCard[]>([]);
  const [archivedIds, setArchivedIds] = useState<string[]>([]);
  const [loading, setLoading] = useState(true);
  const [code, setCode] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    if (!supabase || !userId) return;
    setError(null);
    const [groupsRes, memRes] = await Promise.all([
      withRetry(() =>
        supabase!
          .from("groups")
          .select("id, name, budget_kzt, gift_date, status")
          .order("created_at", { ascending: false }),
      ),
      withRetry(() =>
        supabase!
          .from("group_members")
          .select("group_id, archived_at")
          .eq("user_id", userId),
      ),
    ]);
    setLoading(false);
    if (groupsRes.error) setError(groupsRes.error.message);
    else setGroups((groupsRes.data ?? []) as GroupCard[]);
    if (!memRes.error && memRes.data) {
      setArchivedIds(
        (memRes.data as { group_id: string; archived_at: string | null }[])
          .filter((m) => Boolean(m.archived_at))
          .map((m) => m.group_id),
      );
    }
  }, [userId]);

  useEffect(() => {
    const pending = localStorage.getItem(PENDING_JOIN);
    if (pending && supabase && userId) {
      api<{ groupId: string }>("/api/groups/global/draw", { action: "join_group", code: pending })
        .then((res) => {
          localStorage.removeItem(PENDING_JOIN);
          navigate(`/g/${res.groupId}`, { replace: true });
        })
        .catch(() => {
          localStorage.removeItem(PENDING_JOIN);
          void load();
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

  async function toggleArchive(groupId: string) {
    if (!supabase || !userId) return;
    const currentlyArchived = archivedIds.includes(groupId);
    setArchivedIds((prev) =>
      currentlyArchived ? prev.filter((id) => id !== groupId) : [...prev, groupId],
    );
    const { error: rpcError } = await supabase.rpc("set_group_archived", {
      p_group_id: groupId,
      p_archived: !currentlyArchived,
    });
    if (rpcError) {
      setError(rpcError.message);
      await load();
    }
  }

  async function joinCode() {
    if (!supabase) return;
    setBusy(true);
    setError(null);
    try {
      const res = await api<{ groupId: string }>("/api/groups/global/draw", {
        action: "join_group",
        code: code.trim(),
      });
      navigate(`/g/${res.groupId}`);
    } catch (joinErr) {
      setError(joinErr instanceof Error ? joinErr.message : t.hintsError);
    } finally {
      setBusy(false);
    }
  }

  const rawFirst = profile?.display_name ? safeName(profile.display_name, userId, locale).split(" ")[0] : "";
  const firstName = rawFirst && rawFirst !== t.participant ? rawFirst : "";

  const archivedSet = new Set(archivedIds);
  const activeGroups = groups.filter((g) => !archivedSet.has(g.id));
  const archivedGroups = groups.filter((g) => archivedSet.has(g.id));

  return (
    <main className="screen">
      <Top title={t.appTitle} />

      <div className="santa-stage" style={{ marginTop: 124 }}>
        <SantaPeek />
        <section className="card">
          <GiftDivider />

          <h1 className="display" style={{ fontSize: 30, margin: "4px 0 6px", textAlign: "center" }}>
            {firstName ? t.helloName(firstName) : t.appTitle}
          </h1>
          <p className="muted" style={{ textAlign: "center", margin: 0 }}>
            {t.homeDesc}
          </p>

          <Link to="/new" className="btn btn-gold" style={{ marginTop: 18 }}>
            <Gift3D size={20} />
            {t.createGroupArrow}
          </Link>

          <div className="subpanel">
            <strong style={{ fontSize: 14 }}>{t.joinByCode}</strong>
            <div className="row" style={{ marginTop: 8 }}>
              <div className="field" style={{ flex: 1, marginTop: 0 }}>
                <input
                  value={code}
                  onChange={(event) => setCode(event.target.value.toUpperCase())}
                  placeholder={t.inviteCodePlaceholder}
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
                {t.joinBtn}
              </button>
            </div>
          </div>
        </section>
      </div>

      {error ? (
        <div className="banner">
          <div>{error}</div>
          <button type="button" className="linkish" style={{ padding: "4px 0 0" }} onClick={() => void load()}>
            {t.retryLoad}
          </button>
        </div>
      ) : null}

      <div style={{ marginTop: 20 }}>
        <div className="between" style={{ marginBottom: 10 }}>
          <span className="eyebrow">{t.myGroups} · {activeGroups.length}</span>
        </div>

        <div className="stack">
          {loading ? (
            <div className="card-soft">
              <p className="muted-light" style={{ margin: 0 }}>{t.loadingGroups}</p>
            </div>
          ) : null}

          {!loading && activeGroups.map((group) => (
            <div key={group.id} className="card" style={{ padding: "18px 20px" }}>
              <Link to={`/g/${group.id}`} style={{ display: "block", textDecoration: "none" }}>
                <div className="between">
                  <strong style={{ fontSize: 16 }}>{group.name}</strong>
                  <span className={statusClass(group.status)}>{statusLabel(group.status, locale)}</span>
                </div>
                <p className="muted" style={{ marginTop: 6 }}>
                  {t.budgetPrefix} {formatKzt(group.budget_kzt, locale)} · {t.exchangeShort} {formatDay(group.gift_date, locale)}
                </p>
              </Link>
              <div style={{ marginTop: 8, textAlign: "right" }}>
                <button
                  type="button"
                  className="linkish"
                  style={{ fontSize: 12, color: "var(--ink-soft)", padding: 0 }}
                  onClick={() => void toggleArchive(group.id)}
                >
                  {t.hideToArchive}
                </button>
              </div>
            </div>
          ))}

          {!loading && !error && activeGroups.length === 0 ? (
            <div className="card-soft" style={{ textAlign: "center" }}>
              <p style={{ margin: "0 0 4px", fontWeight: 600 }}>{t.noActiveGroups}</p>
              <p className="muted-light" style={{ margin: 0 }}>
                {t.noActiveGroupsDesc}
              </p>
            </div>
          ) : null}

          {!loading && archivedGroups.length > 0 ? (
            <details className="card-soft" style={{ marginTop: 8 }}>
              <summary style={{ cursor: "pointer", fontWeight: 600, fontSize: 14 }}>
                {t.archiveTitle} ({archivedGroups.length})
              </summary>
              <div className="stack" style={{ marginTop: 12 }}>
                {archivedGroups.map((group) => (
                  <div key={group.id} className="between" style={{ paddingTop: 8, borderTop: "1px solid rgba(255,255,255,0.12)" }}>
                    <Link to={`/g/${group.id}`} style={{ textDecoration: "none", flex: 1 }}>
                      <div style={{ fontWeight: 600, fontSize: 14.5 }}>{group.name}</div>
                      <div className="muted-light" style={{ fontSize: 12.5 }}>{statusLabel(group.status, locale)}</div>
                    </Link>
                    <button type="button" className="linkish" style={{ fontSize: 12.5 }} onClick={() => void toggleArchive(group.id)}>
                      {t.unarchive}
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
