import { FormEvent, useState } from "react";
import { Navigate, useNavigate } from "react-router-dom";
import { useAuth } from "../lib/auth";
import { PENDING_JOIN } from "../lib/format";
import { supabase } from "../lib/supabase";
import { GiftDivider, Holly, IconGift, IconPerson, SantaPeek, Splash } from "../components/ui";

export function LoginPage() {
  const { session, booting, authError } = useAuth();
  const navigate = useNavigate();
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [code, setCode] = useState("");
  const [mode, setMode] = useState<"email" | "phone">("email");
  const [sent, setSent] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  if (booting) return <Splash />;
  if (session) return <Navigate to="/" replace />;

  const pending = localStorage.getItem(PENDING_JOIN);
  const redirectTo = pending ? `${window.location.origin}/join/${pending}` : window.location.origin;
  const inTelegram = Boolean(window.Telegram?.WebApp?.initData);

  async function sendEmail(event: FormEvent) {
    event.preventDefault();
    if (!supabase) return;
    setBusy(true);
    setError(null);
    const { error: otpError } = await supabase.auth.signInWithOtp({
      email: email.trim(),
      options: { emailRedirectTo: redirectTo },
    });
    setBusy(false);
    if (otpError) setError(otpError.message);
    else setSent(true);
  }

  async function sendPhone(event: FormEvent) {
    event.preventDefault();
    if (!supabase) return;
    setBusy(true);
    setError(null);
    const { error: otpError } = await supabase.auth.signInWithOtp({ phone: phone.trim() });
    setBusy(false);
    if (otpError) setError("Не удалось отправить код.");
    else setSent(true);
  }

  async function confirmPhone(event: FormEvent) {
    event.preventDefault();
    if (!supabase) return;
    setBusy(true);
    setError(null);
    const { error: verifyError } = await supabase.auth.verifyOtp({
      phone: phone.trim(),
      token: code.trim(),
      type: "sms",
    });
    setBusy(false);
    if (verifyError) setError(verifyError.message);
    else navigate(pending ? `/join/${pending}` : "/");
  }

  return (
    <main className="screen centered">
      <div className="santa-stage">
        <SantaPeek />
        <div className="card card-snow">
          <Holly className="holly-tl" />
          <Holly className="holly-br" />
          <GiftDivider />

          <h1 className="display" style={{ fontSize: 38, margin: "4px 0 8px", textAlign: "center" }}>
            Тайный Санта
          </h1>
          <p className="muted" style={{ textAlign: "center", margin: 0 }}>
            Каждый дарит одному. Свою пару видите только вы — даже организатор не знает чужих пар.
          </p>

          {inTelegram ? (
            <div className="ok" style={{ textAlign: "center", marginTop: 14 }}>
              {authError || "Входим через Telegram…"}
            </div>
          ) : null}

          {authError && !inTelegram ? <div className="banner">{authError}</div> : null}

          <div className="subpanel">
            <div className="row" style={{ gap: 8, fontWeight: 700, fontSize: 14 }}>
              <IconPerson />
              <span>Вход через браузер</span>
            </div>

            <div className="seg">
              <button
                type="button"
                className={mode === "email" ? "seg-btn on" : "seg-btn"}
                onClick={() => { setMode("email"); setSent(false); }}
              >
                ✉ Почта
              </button>
              <button
                type="button"
                className={mode === "phone" ? "seg-btn on" : "seg-btn"}
                onClick={() => { setMode("phone"); setSent(false); }}
              >
                📱 Телефон (SMS)
              </button>
            </div>

            {mode === "email" ? (
              <form onSubmit={sendEmail}>
                <label className="field">
                  <span>✉ Эл. почта</span>
                  <input
                    type="email"
                    required
                    autoComplete="email"
                    value={email}
                    onChange={(event) => setEmail(event.target.value)}
                    placeholder="you@mail.com"
                  />
                </label>
                <button className="btn btn-gold" style={{ marginTop: 14 }} disabled={busy} type="submit">
                  <IconGift size={19} />
                  {busy ? "Отправляем…" : "Получить ссылку для входа →"}
                </button>
                {sent ? <p className="ok">Письмо отправлено! Откройте ссылку из письма.</p> : null}
              </form>
            ) : (
              <form onSubmit={sent ? confirmPhone : sendPhone}>
                <label className="field">
                  <span>📱 Телефон</span>
                  <input required value={phone} onChange={(event) => setPhone(event.target.value)} placeholder="+77001234567" />
                </label>
                {sent ? (
                  <label className="field">
                    <span>Код из SMS</span>
                    <input required value={code} onChange={(event) => setCode(event.target.value)} inputMode="numeric" />
                  </label>
                ) : null}
                <button className="btn btn-gold" style={{ marginTop: 14 }} disabled={busy} type="submit">
                  <IconGift size={19} />
                  {sent ? "Войти →" : "Прислать код →"}
                </button>
              </form>
            )}
            {error ? <p className="banner">{error}</p> : null}
          </div>
        </div>
      </div>
    </main>
  );
}
