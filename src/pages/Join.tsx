import { useEffect, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { useAuth } from "../lib/auth";
import { PENDING_JOIN } from "../lib/format";
import { supabase } from "../lib/supabase";
import { Splash } from "../components/ui";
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
    <main className="screen">
      <div className="center-screen">
        <div>
          <h1 className="display" style={{ fontSize: 42 }}>Вступаем…</h1>
          {error ? (
            <>
              <p className="banner">{error}</p>
              <button type="button" className="btn btn-gold" onClick={() => navigate("/")}>На главную</button>
            </>
          ) : (
            <p className="muted">Код {normalized}</p>
          )}
        </div>
      </div>
    </main>
  );
}
