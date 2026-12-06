import { useEffect, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { api } from "../lib/api";
import { useAuth } from "../lib/auth";
import { PENDING_JOIN } from "../lib/format";
import { supabase } from "../lib/supabase";
import { GiftDivider, SantaPeek, Splash } from "../components/ui";
import { LoginPage } from "./Login";

export function JoinPage() {
  const { code = "" } = useParams();
  const normalized = code.trim().toUpperCase();
  const { session, booting } = useAuth();
  const navigate = useNavigate();
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (normalized) localStorage.setItem(PENDING_JOIN, normalized);
  }, [normalized]);

  useEffect(() => {
    if (booting || !session || !supabase || !normalized) return;
    let cancel = false;
    supabase.rpc("join_group", { p_code: normalized }).then(({ data, error: joinError }) => {
      if (cancel) return;
      if (joinError) setError(joinError.message);
      else {
        localStorage.removeItem(PENDING_JOIN);
        api("/api/notify/message", { kind: "joined", groupId: data }).catch(() => undefined);
        navigate(`/g/${data}`, { replace: true });
      }
    });
    return () => {
      cancel = true;
    };
  }, [booting, session, normalized, navigate]);

  if (booting) return <Splash />;
  if (!session) return <LoginPage />;
  return (
    <main className="screen centered">
      <div className="santa-stage">
        <SantaPeek />
        <div className="card" style={{ textAlign: "center" }}>
          <GiftDivider />
          <h1 className="display" style={{ fontSize: 30, margin: "6px 0" }}>Вступаем в группу…</h1>
          {error ? (
            <>
              <div className="banner">{error}</div>
              <button type="button" className="btn btn-gold" style={{ marginTop: 14 }} onClick={() => navigate("/")}>
                На главную
              </button>
            </>
          ) : (
            <p className="muted">Код приглашения: <strong>{normalized}</strong></p>
          )}
        </div>
      </div>
    </main>
  );
}
