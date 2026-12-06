import { useEffect, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { api } from "../lib/api";
import { useAuth } from "../lib/auth";
import { PENDING_JOIN } from "../lib/format";
import { useI18n } from "../lib/i18n";
import { supabase } from "../lib/supabase";
import { GiftDivider, SantaPeek, Splash } from "../components/ui";
import { LoginPage } from "./Login";

export function JoinPage() {
  const { code = "" } = useParams();
  const normalized = code.trim().toUpperCase();
  const { session, booting } = useAuth();
  const { t } = useI18n();
  const navigate = useNavigate();
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (normalized) localStorage.setItem(PENDING_JOIN, normalized);
  }, [normalized]);

  useEffect(() => {
    if (booting || !session || !supabase || !normalized) return;
    let cancel = false;
    api<{ groupId: string }>("/api/groups/global/draw", { action: "join_group", code: normalized })
      .then((res) => {
        if (cancel) return;
        localStorage.removeItem(PENDING_JOIN);
        navigate(`/g/${res.groupId}`, { replace: true });
      })
      .catch((joinError) => {
        if (!cancel) setError(joinError instanceof Error ? joinError.message : t.hintsError);
      });
    return () => {
      cancel = true;
    };
  }, [booting, session, normalized, navigate, t.hintsError]);

  if (booting) return <Splash />;
  if (!session) return <LoginPage />;
  return (
    <main className="screen centered">
      <div className="santa-stage">
        <SantaPeek />
        <div className="card" style={{ textAlign: "center" }}>
          <GiftDivider />
          <h1 className="display" style={{ fontSize: 30, margin: "6px 0" }}>{t.joiningTitle}</h1>
          {error ? (
            <>
              <div className="banner">{error}</div>
              <button type="button" className="btn btn-gold" style={{ marginTop: 14 }} onClick={() => navigate("/")}>
                {t.toHome}
              </button>
            </>
          ) : (
            <p className="muted">{t.inviteCodeLabel} <strong>{normalized}</strong></p>
          )}
        </div>
      </div>
    </main>
  );
}
