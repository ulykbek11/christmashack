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
      <path d="M15 5 L8 12 L15 19" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

export function IconPerson() {
  return (
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <circle cx="12" cy="8" r="3.4" stroke="currentColor" strokeWidth="1.9" />
      <path d="M5.5 19.5c1.4-3 3.6-4.5 6.5-4.5s5.1 1.5 6.5 4.5" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" />
    </svg>
  );
}

export function IconSend() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path d="M4 12h15M13 6l6 6-6 6" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

export function IconGift({ size = 18 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <rect x="3" y="9" width="18" height="12" rx="2.5" fill="#e9b24c" stroke="#9e6415" strokeWidth="1.4" />
      <rect x="2" y="7" width="20" height="4" rx="1.5" fill="#f6c762" stroke="#9e6415" strokeWidth="1.3" />
      <rect x="10.5" y="7" width="3" height="14" fill="#c92d3e" />
      <path d="M12 7c-1.8-2.8-5-3-5-1s3.2 1.2 5 1Zm0 0c1.8-2.8 5-3 5-1s-3.2 1.2-5 1Z" fill="#d93848" stroke="#8f1826" strokeWidth="1.1" />
    </svg>
  );
}

export function IconShare({ size = 18 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path d="M12 15V4m0 0-4 4m4-4 4 4" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M4 14v4a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-4" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
    </svg>
  );
}

export function IconCopy({ size = 17 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <rect x="9" y="9" width="11" height="11" rx="2" stroke="currentColor" strokeWidth="1.9" />
      <path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1" stroke="currentColor" strokeWidth="1.9" />
    </svg>
  );
}

export function IconChat({ size = 18 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path d="M4 6a2 2 0 0 1 2-2h12a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H9l-5 4V6Z" stroke="currentColor" strokeWidth="1.9" strokeLinejoin="round" />
    </svg>
  );
}

export function IconSparkles({ size = 18 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path d="M12 3l1.8 4.6L18.5 9l-4.7 1.4L12 15l-1.8-4.6L5.5 9l4.7-1.4L12 3Z" stroke="currentColor" strokeWidth="1.9" strokeLinejoin="round" />
      <path d="M19 15l.9 2.1L22 18l-2.1.9L19 21l-.9-2.1L16 18l2.1-.9L19 15Z" fill="currentColor" />
    </svg>
  );
}

export function SantaPeek() {
  return (
    <div className="santa-peek-wrap" aria-hidden="true">
      <svg viewBox="0 0 220 112" fill="none">
        {/* Hat tail & pompom */}
        <path d="M138 22c18 2 28 14 29 28l-15 2c-2-10-8-16-18-17" fill="#c72838" />
        <circle cx="163" cy="52" r="10" fill="#ffffff" />
        {/* Hat body */}
        <path d="M68 48C72 16 112 6 144 24c8 5 12 16 10 26H68Z" fill="#d32e3f" />
        <rect x="61" y="42" width="98" height="17" rx="8.5" fill="#ffffff" />
        {/* Face */}
        <circle cx="110" cy="69" r="30" fill="#ffd9bf" />
        {/* Cheeks */}
        <ellipse cx="90" cy="72" rx="6.5" ry="4" fill="#f79ca1" opacity="0.72" />
        <ellipse cx="130" cy="72" rx="6.5" ry="4" fill="#f79ca1" opacity="0.72" />
        {/* Happy squinting eyes */}
        <path d="M93 64c2.5-3.5 7-3.5 9.5 0" stroke="#4a2b20" strokeWidth="2.5" strokeLinecap="round" />
        <path d="M117.5 64c2.5-3.5 7-3.5 9.5 0" stroke="#4a2b20" strokeWidth="2.5" strokeLinecap="round" />
        {/* Nose */}
        <ellipse cx="110" cy="70" rx="6.5" ry="5" fill="#f19c94" />
        {/* Fluffy beard & mustache */}
        <path d="M77 74c0 18 14 32 33 32s33-14 33-32c-7 5-17 4-33 4s-26 1-33-4Z" fill="#ffffff" />
        <path d="M89 76c7 6 16 5 21 0 5 5 14 6 21 0" fill="#f7f5f2" />
        {/* Smile */}
        <path d="M104 82c3.5 4 8.5 4 12 0" stroke="#783f35" strokeWidth="2.2" strokeLinecap="round" />
        {/* Left & Right Mittens gripping the snowy card edge */}
        <rect x="34" y="83" width="32" height="22" rx="11" fill="#c72838" />
        <rect x="32" y="96" width="35" height="9" rx="4.5" fill="#ffffff" />
        <rect x="154" y="83" width="32" height="22" rx="11" fill="#c72838" />
        <rect x="153" y="96" width="35" height="9" rx="4.5" fill="#ffffff" />
        {/* Joy sparkles */}
        <path d="M167 28l9-7M173 37l10-1" stroke="#fae4b0" strokeWidth="2.5" strokeLinecap="round" />
      </svg>
    </div>
  );
}

export function Holly({ className }: { className: string }) {
  return (
    <svg className={className} viewBox="0 0 48 48" fill="none" aria-hidden="true">
      <path d="M24 22c-6-10-16-10-20-4 6 4 10 10 18 10" fill="#1e6847" />
      <path d="M26 24c10-4 16 2 16 10-8 0-14-2-16-10" fill="#175439" />
      <path d="M20 26c-8 4-10 12-4 18 4-6 8-10 6-18" fill="#257a54" />
      <circle cx="22" cy="24" r="4" fill="#d32e3f" />
      <circle cx="28" cy="22" r="3.6" fill="#be2636" />
      <circle cx="25" cy="29" r="3.6" fill="#e04151" />
      <circle cx="21" cy="22.8" r="1.2" fill="#ffd9dc" />
    </svg>
  );
}

export function GiftDivider() {
  return (
    <div className="gift-divider" aria-hidden="true">
      <span className="line" />
      <IconGift size={26} />
      <span className="line" />
    </div>
  );
}

export function Sprig({ size = 56 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 72 72" fill="none" aria-hidden="true" style={{ color: "#fae4b0" }}>
      <path d="M36 10 L14 48 H58 L36 10Z" fill="rgba(27, 107, 75, 0.72)" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" />
      <path d="M36 22 L20 56 H52 L36 22Z" fill="rgba(18, 70, 51, 0.92)" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" />
      <rect x="33" y="56" width="6" height="8" rx="1.5" fill="#d59e3e" />
      <circle cx="36" cy="9" r="3.4" fill="#d59e3e" />
      <circle cx="31" cy="36" r="2.6" fill="#d32e3f" />
      <circle cx="42" cy="45" r="2.6" fill="#fae4b0" />
    </svg>
  );
}

export function EnvelopeArt() {
  return (
    <svg width="88" height="64" viewBox="0 0 88 64" fill="none" aria-hidden="true" style={{ color: "#fae4b0", margin: "0 auto" }}>
      <rect x="4" y="10" width="80" height="48" rx="10" fill="rgba(255,253,248,0.1)" stroke="currentColor" strokeWidth="1.6" />
      <path d="M6 14 L44 38 L82 14" stroke="currentColor" strokeWidth="1.6" />
      <circle cx="68" cy="18" r="8" fill="#be2636" />
    </svg>
  );
}

export function Snow() {
  const flakes = Array.from({ length: 20 }, (_, index) => ({
    id: index,
    left: `${(index * 5.2) % 100}%`,
    delay: `${(index * 0.6) % 8}s`,
    duration: `${10 + (index % 5) * 2.2}s`,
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
      <div className="santa-stage" style={{ width: "100%", maxWidth: 340 }}>
        <SantaPeek />
        <div className="card card-snow" style={{ padding: "28px 20px" }}>
          <GiftDivider />
          <p className="display" style={{ fontSize: 32, margin: "4px 0" }}>Тайный Санта</p>
          <p className="muted">Готовим новогодний обмен…</p>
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
        <div className="card card-snow">
          <GiftDivider />
          <h1 className="display" style={{ fontSize: 32, margin: "6px 0", textAlign: "center" }}>Тайный Санта</h1>
          <p className="muted" style={{ textAlign: "center" }}>Приложение ещё не подключено к Supabase.</p>
        </div>
      </div>
    </main>
  );
}
