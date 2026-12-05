import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import { Link, useNavigate } from "react-router-dom";

const ToastContext = createContext<(message: string) => void>(() => undefined);

export function ToastProvider({ children }: { children: ReactNode }) {
  const [message, setMessage] = useState<string | null>(null);
  useEffect(() => {
    if (!message) return;
    const timer = window.setTimeout(() => setMessage(null), 2400);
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
    <svg width="19" height="19" viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path d="M15 5 L8 12 L15 19" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

export function IconPerson() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <circle cx="12" cy="8" r="3.4" stroke="currentColor" strokeWidth="1.8" />
      <path d="M5.5 19.5c1.4-3 3.6-4.5 6.5-4.5s5.1 1.5 6.5 4.5" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
    </svg>
  );
}

export function IconMail() {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <rect x="3" y="5" width="18" height="14" rx="2.5" stroke="currentColor" strokeWidth="1.8" />
      <path d="M4 7l8 6 8-6" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

export function IconPhone() {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <rect x="7" y="2.5" width="10" height="19" rx="2.5" stroke="currentColor" strokeWidth="1.8" />
      <path d="M11 18.5h2" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
    </svg>
  );
}

export function IconSend() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path d="M4 12h15M13 6l6 6-6 6" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

export function IconShare({ size = 17 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path d="M12 15V4m0 0-4 4m4-4 4 4" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M4 14v4a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-4" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
    </svg>
  );
}

export function IconCopy({ size = 16 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <rect x="9" y="9" width="11" height="11" rx="2" stroke="currentColor" strokeWidth="1.8" />
      <path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1" stroke="currentColor" strokeWidth="1.8" />
    </svg>
  );
}

export function IconChat({ size = 17 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path d="M4 6a2 2 0 0 1 2-2h12a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H9l-5 4V6Z" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" />
    </svg>
  );
}

export function SantaPeek() {
  return <img src="/santa-peek.png" alt="" className="santa-peek-img" draggable={false} />;
}

export function Gift3D({ size = 22 }: { size?: number }) {
  return (
    <img
      src="/gift-3d.png"
      alt=""
      width={size}
      height={size}
      style={{ width: size, height: size, objectFit: "contain", flex: "none" }}
      draggable={false}
    />
  );
}

export function GiftDivider() {
  return (
    <div className="gift-divider" aria-hidden="true">
      <span className="line" />
      <Gift3D size={32} />
      <span className="line" />
    </div>
  );
}

export function Snow() {
  const flakes = Array.from({ length: 14 }, (_, index) => ({
    id: index,
    left: `${(index * 7.2) % 100}%`,
    delay: `${(index * 0.7) % 8}s`,
    duration: `${12 + (index % 5) * 2.5}s`,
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
      <div className="santa-stage" style={{ width: "100%", maxWidth: 340 }}>
        <SantaPeek />
        <div className="card" style={{ padding: "28px 20px" }}>
          <GiftDivider />
          <p className="display" style={{ fontSize: 32, margin: "4px 0" }}>Тайный Санта</p>
          <p className="muted">Загрузка…</p>
        </div>
      </div>
    </div>
  );
}

export function SetupScreen() {
  return (
    <main className="screen centered">
      <div className="santa-stage">
        <SantaPeek />
        <div className="card">
          <GiftDivider />
          <h1 className="display" style={{ fontSize: 32, margin: "6px 0", textAlign: "center" }}>Тайный Санта</h1>
          <p className="muted" style={{ textAlign: "center" }}>Приложение ещё не подключено к Supabase.</p>
        </div>
      </div>
    </main>
  );
}
