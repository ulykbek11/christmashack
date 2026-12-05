import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import { Link, useNavigate } from "react-router-dom";

const ToastContext = createContext<(message: string) => void>(() => undefined);

export function ToastProvider({ children }: { children: ReactNode }) {
  const [message, setMessage] = useState<string | null>(null);
  useEffect(() => {
    if (!message) return;
    const timer = window.setTimeout(() => setMessage(null), 2200);
    return () => window.clearTimeout(timer);
  }, [message]);

  return (
    <ToastContext.Provider value={setMessage}>
      {children}
      {message ? <div className="toast">{message}</div> : null}
    </ToastContext.Provider>
  );
}

export function useToast(): (message: string) => void {
  return useContext(ToastContext);
}

export function IconBack() {
  return (
    <svg width="22" height="22" viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path d="M15 5 L8 12 L15 19" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

export function IconPerson() {
  return (
    <svg width="22" height="22" viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <circle cx="12" cy="8" r="3.2" stroke="currentColor" strokeWidth="1.6" />
      <path d="M5.5 19.5c1.4-3 3.6-4.5 6.5-4.5s5.1 1.5 6.5 4.5" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
    </svg>
  );
}

export function IconSend() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path d="M5 12h14M13 6l6 6-6 6" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

export function Sprig({ size = 72 }: { size?: number }) {
  return (
    <svg className="hero-mark" width={size} height={size} viewBox="0 0 72 72" fill="none" aria-hidden="true">
      <path d="M36 64 V18" stroke="currentColor" strokeWidth="1.4" />
      <path d="M36 26c-8 1-14 6-16 12 6-1 12-1 16-4" stroke="currentColor" strokeWidth="1.4" strokeLinejoin="round" />
      <path d="M36 26c8 1 14 6 16 12-6-1-12-1-16-4" stroke="currentColor" strokeWidth="1.4" strokeLinejoin="round" />
      <path d="M36 38c-7 1-12 5-14 10 5-1 10-1 14-3" stroke="currentColor" strokeWidth="1.4" />
      <path d="M36 38c7 1 12 5 14 10-5-1-10-1-14-3" stroke="currentColor" strokeWidth="1.4" />
      <path d="M36 50c-5 1-9 4-10 7 4-1 7-1 10-2" stroke="currentColor" strokeWidth="1.4" />
      <path d="M36 50c5 1 9 4 10 7-4-1-7-1-10-2" stroke="currentColor" strokeWidth="1.4" />
      <circle cx="36" cy="14" r="2.2" fill="currentColor" />
    </svg>
  );
}

export function EnvelopeArt() {
  return (
    <svg className="hero-mark" width="88" height="64" viewBox="0 0 88 64" fill="none" aria-hidden="true">
      <rect x="1" y="8" width="86" height="54" rx="2" stroke="currentColor" strokeWidth="1.4" />
      <path d="M2 10 L44 38 L86 10" stroke="currentColor" strokeWidth="1.4" />
      <circle cx="70" cy="18" r="7" fill="#8e2433" />
    </svg>
  );
}

export function Snow() {
  const flakes = Array.from({ length: 12 }, (_, index) => ({
    id: index,
    left: `${(index * 8.3) % 100}%`,
    delay: `${index * 0.8}s`,
    duration: `${16 + (index % 5) * 3}s`,
    size: index % 3 === 0 ? 4 : 3,
  }));
  return (
    <div className="snow" aria-hidden="true">
      {flakes.map((flake) => (
        <span
          key={flake.id}
          className="flake"
          style={{ left: flake.left, animationDelay: flake.delay, animationDuration: flake.duration, width: flake.size, height: flake.size }}
        />
      ))}
    </div>
  );
}

export function Avatar({ name, url, size = 36 }: { name: string; url?: string | null; size?: number }) {
  const letter = name.trim().slice(0, 1).toUpperCase() || "?";
  if (url) {
    return <img className="avatar" src={url} alt="" width={size} height={size} style={{ width: size, height: size }} />;
  }
  return (
    <span className="avatar" style={{ width: size, height: size, fontSize: size * 0.42 }}>
      {letter}
    </span>
  );
}

export function Top({ title, back = false }: { title: string; back?: boolean }) {
  const navigate = useNavigate();
  useEffect(() => {
    const button = window.Telegram?.WebApp?.BackButton;
    if (!button) return;
    const go = () => navigate(-1);
    if (back) {
      button.show();
      button.onClick(go);
    } else {
      button.hide();
    }
    return () => {
      button.offClick(go);
      if (back) button.hide();
    };
  }, [back, navigate]);

  return (
    <header className="top">
      {back ? (
        <button type="button" className="icon-btn" onClick={() => navigate(-1)} aria-label="Назад">
          <IconBack />
        </button>
      ) : (
        <span />
      )}
      <strong>{title}</strong>
      <Link to="/me" className="icon-btn" aria-label="Профиль">
        <IconPerson />
      </Link>
    </header>
  );
}

export function Splash() {
  return (
    <div className="center-screen">
      <div>
        <Sprig />
        <p className="display" style={{ fontSize: 36, margin: 0 }}>Тайный Санта</p>
      </div>
    </div>
  );
}

export function SetupScreen() {
  return (
    <main className="screen">
      <Sprig />
      <h1 className="display" style={{ fontSize: 44, margin: "8px 0" }}>Тайный Санта</h1>
      <p className="muted">Приложение ещё не подключено.</p>
    </main>
  );
}
