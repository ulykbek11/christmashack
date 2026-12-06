import { FormEvent, useEffect, useState } from "react";
import { api } from "../lib/api";
import { useAuth } from "../lib/auth";
import { formatKzt } from "../lib/format";
import { useI18n } from "../lib/i18n";
import { useToast } from "./ui";

type PoolContribution = {
  userId: string;
  displayName: string;
  amountKzt: number;
  status: "pledged" | "paid";
};

type GroupPool = {
  id: string;
  title: string;
  targetAmountKzt: number;
  note: string;
  creatorId: string;
  creatorName: string;
  isClosed: boolean;
  pledgedKzt: number;
  paidKzt: number;
  contributions: PoolContribution[];
};

export function GroupPoolBox({ groupId, isOrganizer }: { groupId: string; isOrganizer: boolean }) {
  const { session, profile } = useAuth();
  const currentUserId = profile?.id ?? session?.user?.id ?? null;
  const { locale, t } = useI18n();
  const toast = useToast();

  const [pools, setPools] = useState<GroupPool[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [showCreate, setShowCreate] = useState(false);
  const [title, setTitle] = useState("");
  const [targetKzt, setTargetKzt] = useState("15000");
  const [note, setNote] = useState("");
  const [pledgeDrafts, setPledgeDrafts] = useState<Record<string, string>>({});
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancel = false;
    api<{ ok: true; pools: GroupPool[] }>(`/api/groups/${groupId}/draw`, { action: "pool_list" })
      .then((res) => {
        if (!cancel) {
          setPools(res.pools);
          setLoaded(true);
        }
      })
      .catch(() => {
        if (!cancel) setLoaded(true);
      });
    return () => {
      cancel = true;
    };
  }, [groupId]);

  async function runPoolAction(key: string, payload: Record<string, unknown>, toastMessage?: string) {
    setBusyId(key);
    setError(null);
    try {
      const res = await api<{ ok: true; pools: GroupPool[] }>(`/api/groups/${groupId}/draw`, payload);
      setPools(res.pools);
      if (toastMessage) toast(toastMessage);
      return true;
    } catch (err) {
      setError(err instanceof Error ? err.message : t.retry);
      return false;
    } finally {
      setBusyId(null);
    }
  }

  async function createPool(event: FormEvent) {
    event.preventDefault();
    const ok = await runPoolAction(
      "create",
      {
        action: "pool_create",
        title,
        targetAmountKzt: Number(targetKzt),
        note,
      },
      t.poolCreatedToast,
    );
    if (ok) {
      setTitle("");
      setNote("");
      setShowCreate(false);
    }
  }

  return (
    <details className="details-box" style={{ marginTop: 0 }}>
      <summary>
        <span>{t.poolSummary}</span>
        {loaded && pools.length > 0 ? (
          <span className="wish-tag price" style={{ marginBottom: 0 }}>{t.poolCountUnit(pools.length)}</span>
        ) : null}
      </summary>

      <div style={{ marginTop: 10 }}>
        <p className="muted" style={{ marginTop: 0 }}>{t.poolDesc}</p>

        <button
          type="button"
          className="btn btn-ghost"
          onClick={() => setShowCreate((prev) => !prev)}
        >
          {showCreate ? t.poolHideForm : t.poolNewBtn}
        </button>

        {showCreate ? (
          <form onSubmit={createPool} style={{ marginTop: 10, paddingTop: 10, borderTop: "1px solid var(--ivory-line)" }}>
            <label className="field" style={{ marginTop: 0 }}>
              <span>{t.poolTitleLabel}</span>
              <input
                required
                minLength={2}
                maxLength={140}
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder={t.poolTitlePlaceholder}
              />
            </label>
            <label className="field">
              <span>{t.poolTargetLabel}</span>
              <input
                required
                type="number"
                min={500}
                max={100000000}
                value={targetKzt}
                onChange={(e) => setTargetKzt(e.target.value)}
              />
            </label>
            <label className="field">
              <span>{t.poolNoteLabel}</span>
              <input
                maxLength={300}
                value={note}
                onChange={(e) => setNote(e.target.value)}
                placeholder={t.poolNotePlaceholder}
              />
            </label>
            <button className="btn btn-pine" style={{ marginTop: 10 }} type="submit" disabled={busyId === "create"}>
              {busyId === "create" ? t.sending : t.poolCreateBtn}
            </button>
          </form>
        ) : null}

        {error ? <p className="banner">{error}</p> : null}

        {loaded && pools.length === 0 ? <p className="muted" style={{ marginTop: 10 }}>{t.poolEmpty}</p> : null}

        {pools.map((pool) => {
          const canManage = isOrganizer || pool.creatorId === currentUserId;
          const myContrib = pool.contributions.find((c) => c.userId === currentUserId) ?? null;
          const draftValue = pledgeDrafts[pool.id] ?? (myContrib ? String(myContrib.amountKzt) : "2000");
          const pledgedPct = Math.min(100, Math.round((pool.pledgedKzt / Math.max(1, pool.targetAmountKzt)) * 100));
          const paidPct = Math.min(100, Math.round((pool.paidKzt / Math.max(1, pool.targetAmountKzt)) * 100));

          return (
            <div
              key={pool.id}
              style={{
                marginTop: 12,
                paddingTop: 12,
                borderTop: "1px solid var(--ivory-line)",
              }}
            >
              <div className="between" style={{ gap: 8 }}>
                <strong style={{ fontSize: 14.5 }}>{pool.title}</strong>
                {pool.isClosed ? <span className="wish-tag anti" style={{ marginBottom: 0 }}>{t.poolClosedBadge}</span> : null}
              </div>

              {pool.note ? <div className="muted" style={{ marginTop: 3 }}>{pool.note}</div> : null}

              <div className="pool-bar" aria-label={pool.title}>
                <div className="pool-bar-pledged" style={{ width: `${pledgedPct}%` }} />
                <div className="pool-bar-paid" style={{ width: `${paidPct}%` }} />
              </div>

              <div className="muted" style={{ fontSize: 12.5, marginTop: 0 }}>
                {t.poolCollectedOf(
                  formatKzt(pool.paidKzt, locale),
                  formatKzt(pool.pledgedKzt, locale),
                  formatKzt(pool.targetAmountKzt, locale),
                )}
              </div>

              {!pool.isClosed ? (
                <form
                  className="row"
                  style={{ gap: 8, marginTop: 8, alignItems: "flex-end" }}
                  onSubmit={(e) => {
                    e.preventDefault();
                    void runPoolAction(
                      `pledge:${pool.id}`,
                      {
                        action: "pool_pledge",
                        poolId: pool.id,
                        amountKzt: Number(draftValue),
                      },
                      t.poolSavedToast,
                    );
                  }}
                >
                  <label className="field" style={{ flex: 1, marginTop: 0 }}>
                    <span>{t.poolPledgeLabel}</span>
                    <input
                      type="number"
                      min={100}
                      max={100000000}
                      value={draftValue}
                      onChange={(e) => setPledgeDrafts((prev) => ({ ...prev, [pool.id]: e.target.value }))}
                    />
                  </label>
                  <button
                    type="submit"
                    className="btn btn-pine"
                    style={{ width: "auto", padding: "0 14px" }}
                    disabled={busyId === `pledge:${pool.id}`}
                  >
                    {myContrib ? t.poolUpdateBtn : t.poolJoinBtn}
                  </button>
                </form>
              ) : null}

              {myContrib ? (
                <div className="row" style={{ gap: 10, marginTop: 6, flexWrap: "wrap" }}>
                  <button
                    type="button"
                    className="linkish"
                    style={{ padding: 0, fontSize: 12.5 }}
                    onClick={() =>
                      void runPoolAction(
                        `status:${pool.id}:${myContrib.userId}`,
                        {
                          action: "pool_status",
                          poolId: pool.id,
                          targetUserId: myContrib.userId,
                          status: myContrib.status === "paid" ? "pledged" : "paid",
                        },
                        t.poolSavedToast,
                      )
                    }
                  >
                    {myContrib.status === "paid" ? t.poolMarkPledgedBtn : t.poolMarkPaidBtn}
                  </button>
                  <button
                    type="button"
                    className="linkish"
                    style={{ padding: 0, fontSize: 12.5, color: "var(--danger)" }}
                    onClick={() =>
                      void runPoolAction(
                        `leave:${pool.id}`,
                        { action: "pool_leave", poolId: pool.id },
                        t.poolSavedToast,
                      )
                    }
                  >
                    {t.poolLeaveBtn}
                  </button>
                </div>
              ) : null}

              {pool.contributions.length > 0 ? (
                <div style={{ marginTop: 8, display: "grid", gap: 6 }}>
                  {pool.contributions.map((c) => (
                    <div key={c.userId} className="between" style={{ fontSize: 13 }}>
                      <span>
                        {c.displayName} · <strong>{formatKzt(c.amountKzt, locale)}</strong>
                      </span>
                      <div className="row" style={{ gap: 8 }}>
                        <span className={c.status === "paid" ? "wish-tag want" : "wish-tag price"} style={{ marginBottom: 0 }}>
                          {c.status === "paid" ? t.poolStatusPaid : t.poolStatusPledged}
                        </span>
                        {canManage && c.userId !== currentUserId ? (
                          <button
                            type="button"
                            className="linkish"
                            style={{ padding: 0, fontSize: 12 }}
                            onClick={() =>
                              void runPoolAction(
                                `status:${pool.id}:${c.userId}`,
                                {
                                  action: "pool_status",
                                  poolId: pool.id,
                                  targetUserId: c.userId,
                                  status: c.status === "paid" ? "pledged" : "paid",
                                },
                                t.poolSavedToast,
                              )
                            }
                          >
                            {c.status === "paid" ? t.poolMarkPledgedBtn : t.poolMarkPaidBtn}
                          </button>
                        ) : null}
                      </div>
                    </div>
                  ))}
                </div>
              ) : null}

              {canManage ? (
                <div className="row" style={{ gap: 12, marginTop: 10 }}>
                  <button
                    type="button"
                    className="linkish"
                    style={{ padding: 0, fontSize: 12.5 }}
                    onClick={() =>
                      void runPoolAction(
                        `toggle:${pool.id}`,
                        { action: "pool_toggle", poolId: pool.id, isClosed: !pool.isClosed },
                        t.poolSavedToast,
                      )
                    }
                  >
                    {pool.isClosed ? t.poolReopenBtn : t.poolCloseBtn}
                  </button>
                  <button
                    type="button"
                    className="linkish"
                    style={{ padding: 0, fontSize: 12.5, color: "var(--danger)" }}
                    onClick={() => {
                      if (!confirm(t.poolDeleteConfirm)) return;
                      void runPoolAction(`del:${pool.id}`, { action: "pool_delete", poolId: pool.id }, t.poolSavedToast);
                    }}
                  >
                    {t.poolDeleteBtn}
                  </button>
                </div>
              ) : null}
            </div>
          );
        })}
      </div>
    </details>
  );
}
