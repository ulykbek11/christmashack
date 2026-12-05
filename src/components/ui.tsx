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
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path d="M15 5 L8 12 L15 19" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

export function IconPerson() {
  return (
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <circle cx="12" cy="8" r="3.4" stroke="currentColor" strokeWidth="1.8" />
      <path d="M5.5 19.5c1.4-3 3.6-4.5 6.5-4.5s5.1 1.5 6.5 4.5" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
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

export function IconGift({ size = 18 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <rect x="3" y="9" width="18" height="12" rx="2" stroke="currentColor" strokeWidth="1.8" />
      <path d="M2 9h20v3H2zM12 9v12" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" />
      <path d="M12 9c-1.5-3-5-3.5-5-1.2C7 9.2 10 9 12 9Zm0 0c1.5-3 5-3.5 5-1.2C17 9.2 14 9 12 9Z" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" />
    </svg>
  );
}

export function IconShare({ size = 18 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path d="M12 15V4m0 0-4 4m4-4 4 4" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M4 14v4a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-4" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
    </svg>
  );
}

export function IconCopy({ size = 17 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <rect x="9" y="9" width="11" height="11" rx="2" stroke="currentColor" strokeWidth="1.8" />
      <path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1" stroke="currentColor" strokeWidth="1.8" />
    </svg>
  );
}

export function IconChat({ size = 18 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path d="M4 6a2 2 0 0 1 2-2h12a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H9l-5 4V6Z" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" />
    </svg>
  );
}

export function IconSparkles({ size = 18 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path d="M12 3l1.8 4.6L18.5 9l-4.7 1.4L12 15l-1.8-4.6L5.5 9l4.7-1.4L12 3Z" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" />
      <path d="M19 15l.9 2.1L22 18l-2.1.9L19 21l-.9-2.1L16 18l2.1-.9L19 15Z" fill="currentColor" />
    </svg>
  );
}

export function Garland() {
  const bulbs = [
    { x: 24, y: 12, color: "#f5dfab" },
    { x: 76, y: 16, color: "#e05a6b" },
    { x: 132, y: 12, color: "#72d6a6" },
    { x: 188, y: 16, color: "#f5dfab" },
    { x: 244, y: 12, color: "#e05a6b" },
    { x: 300, y: 16, color: "#72d6a6" },
    { x: 356, y: 12, color: "#f5dfab" },
    { x: 412, y: 15, color: "#e05a6b" },
  ];
  return (
    <svg className="garland" viewBox="0 0 440 24" fill="none" preserveAspectRatio="none" aria-hidden="true">
      <path
        d="M0 4 Q55 18 110 8 T220 10 T330 10 T440 6"
        stroke="rgba(245, 223, 171, 0.35)"
        strokeWidth="1.4"
      />
      {bulbs.map((bulb) => (
        <g key={bulb.x} className="garland-bulb">
          <circle cx={bulb.x} cy={bulb.y} r="6" fill={bulb.color} opacity="0.24" />
          <circle cx={bulb.x} cy={bulb.y} r="2.7" fill={bulb.color} />
        </g>
      ))}
    </svg>
  );
}

export function Sprig({ size = 58 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 72 72" fill="none" aria-hidden="true" style={{ color: "#f5dfab" }}>
      <path d="M36 10 L14 48 H58 L36 10Z" fill="rgba(27, 107, 75, 0.55)" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" />
      <path d="M36 22 L20 56 H52 L36 22Z" fill="rgba(18, 70, 51, 0.85)" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" />
      <rect x="33" y="56" width="6" height="8" rx="1.5" fill="#d9a441" />
      <circle cx="36" cy="9" r="3.2" fill="#d9a441" />
      <circle cx="31" cy="36" r="2.4" fill="#e05a6b" />
      <circle cx="42" cy="45" r="2.4" fill="#f5dfab" />
    </svg>
  );
}

export function EnvelopeArt() {
  return (
    <svg width="88" height="64" viewBox="0 0 88 64" fill="none" aria-hidden="true" style={{ color: "#f5dfab", margin: "0 auto" }}>
      <rect x="4" y="10" width="80" height="48" rx="8" fill="rgba(255,253,247,0.08)" stroke="currentColor" strokeWidth="1.6" />
      <path d="M6 14 L44 38 L82 14" stroke="currentColor" strokeWidth="1.6" />
      <circle cx="68" cy="18" r="8" fill="#be2b3c" />
    </svg>
  );
}

export function Snow() {
  const flakes = Array.from({ length: 18 }, (_, index) => ({
    id: index,
    left: `${(index * 5.7) % 100}%`,
    delay: `${(index * 0.65) % 8}s`,
    duration: `${11 + (index % 5) * 2.5}s`,
    size: index % 3 === 0 ? 5 : index % 2 === 0 ? 4 : 3,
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
        <Sprig size={72} />
        <p className="display" style={{ fontSize: 34, margin: "12px 0 4px" }}>Тайный Санта</p>
        <p className="muted-light">Готовим сани…</p>
      </div>
    </div>
  );
}

export function SetupScreen() {
  return (
    <main className="screen">
      <div className="hero-panel">
        <Sprig />
        <h1 className="display" style={{ fontSize: 36, margin: "8px 0" }}>Тайный Санта</h1>
        <p className="muted-light">Приложение ещё не подключено к Supabase.</p>
      </div>
    </main>
  );
}
