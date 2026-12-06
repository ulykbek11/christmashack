import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import { Link, useNavigate } from "react-router-dom";
import { pluralize, safeName } from "../lib/format";
import { useI18n } from "../lib/i18n";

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

export function Avatar({
  name,
  url,
  size = 36,
  seed,
}: {
  name: string;
  url?: string | null;
  size?: number;
  seed?: string;
}) {
  const { locale } = useI18n();
  const clean = safeName(name, seed, locale);
  const letter = clean.replace(/^@/, "").slice(0, 1).toUpperCase() || "У";
  if (url) {
    return <img className="avatar" src={url} alt="" width={size} height={size} style={{ width: size, height: size }} />;
  }
  return (
    <span className="avatar" style={{ width: size, height: size, fontSize: size * 0.42 }}>
      {letter}
    </span>
  );
}

export function FestiveProgress({
  bought,
  received,
  total,
}: {
  bought: number;
  received: number;
  total: number;
}) {
  const { locale, t } = useI18n();
  const safeTotal = Math.max(1, total);
  const pct = Math.min(100, Math.round(((bought + received) / (safeTotal * 2)) * 100));
  const boughtRatio = Math.min(1, bought / safeTotal);
  const receivedRatio = Math.min(1, received / safeTotal);
  const ornaments = [
    { x: 60, y: 40, show: pct >= 15, color: "#d13543" },
    { x: 47, y: 58, show: pct >= 35, color: "#e8bf6a" },
    { x: 72, y: 60, show: pct >= 55, color: "#d13543" },
    { x: 42, y: 78, show: pct >= 75, color: "#54d38a" },
    { x: 64, y: 76, show: pct >= 90, color: "#e8bf6a" },
    { x: 78, y: 79, show: pct >= 100, color: "#d13543" },
  ];

  return (
    <div className="festive-progress">
      <div className="globe-box" aria-label={`${t.groupProgress} ${pct}%`}>
        <svg viewBox="0 0 120 124" width="112" height="116" aria-hidden="true">
          <defs>
            <clipPath id="globeClip">
              <circle cx="60" cy="54" r="46" />
            </clipPath>
            <linearGradient id="globeFill" x1="0" y1="1" x2="0" y2="0">
              <stop offset="0%" stopColor="#1b6b4b" stopOpacity="0.88" />
              <stop offset="100%" stopColor="#35a976" stopOpacity="0.55" />
            </linearGradient>
          </defs>
          <circle cx="60" cy="54" r="46" fill="#0d2a21" stroke="#d59e3e" strokeWidth="2.5" />
          <g clipPath="url(#globeClip)">
            <rect
              x="12"
              y={100 - Math.round((pct / 100) * 92)}
              width="96"
              height="96"
              fill="url(#globeFill)"
              style={{ transition: "y 0.45s ease" }}
            />
            <path d="M60 20 L35 64 H85 Z" fill="#18543d" />
            <path d="M60 36 L29 84 H91 Z" fill="#134431" />
            <rect x="55" y="84" width="10" height="10" fill="#7c5228" />
            <circle cx="60" cy="18" r={pct === 100 ? 5.5 : 3.5} fill={pct === 100 ? "#fae4b0" : "#b89f6d"} />
            {ornaments.map((o, idx) =>
              o.show ? <circle key={idx} cx={o.x} cy={o.y} r="3.6" fill={o.color} /> : null,
            )}
            <path d="M14 92 Q60 85 106 92 L106 104 L14 104 Z" fill="#f7f2e8" />
          </g>
          <circle cx="43" cy="34" r="8" fill="#ffffff" opacity="0.12" />
          <rect x="31" y="99" width="58" height="14" rx="5" fill="#7c4e24" stroke="#d59e3e" strokeWidth="1.5" />
          <text x="60" y="109.5" textAnchor="middle" fill="#fae4b0" fontSize="9.5" fontWeight="700">
            {pct}%
          </text>
        </svg>
      </div>
      <div style={{ flex: 1, minWidth: 0 }}>
        <div style={{ fontWeight: 700, fontSize: 15 }}>{t.groupProgress}</div>
        <p className="muted" style={{ marginTop: 4 }}>
          {t.boughtLabel} <strong>{bought}</strong> {t.ofWord} {total} {pluralize(total, "подарка", "подарков", "подарков", locale, "сыйлық", ["gift", "gifts"])} ({Math.round(boughtRatio * 100)}%)
        </p>
        <p className="muted" style={{ marginTop: 2 }}>
          {t.receivedLabel} <strong>{received}</strong> {t.ofWord} {total} ({Math.round(receivedRatio * 100)}%)
        </p>
        <p className="muted" style={{ marginTop: 6, fontSize: 12 }}>
          {t.progressHint}
        </p>
      </div>
    </div>
  );
}

export function Top({ title, back = false }: { title: string; back?: boolean }) {
  const navigate = useNavigate();
  const { t } = useI18n();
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
        <button type="button" className="icon-btn" onClick={() => navigate(-1)} aria-label={t.back}>
          <IconBack />
        </button>
      ) : (
        <span />
      )}
      <strong>{title}</strong>
      <Link to="/me" className="icon-btn" aria-label={t.profile}>
        <IconPerson />
      </Link>
    </header>
  );
}

export function Splash() {
  const { t } = useI18n();
  return (
    <div className="center-screen">
      <div className="santa-stage" style={{ width: "100%", maxWidth: 340 }}>
        <SantaPeek />
        <div className="card" style={{ padding: "28px 20px" }}>
          <GiftDivider />
          <p className="display" style={{ fontSize: 32, margin: "4px 0" }}>{t.appTitle}</p>
          <p className="muted">{t.loading}</p>
        </div>
      </div>
    </div>
  );
}

export function SetupScreen() {
  const { t } = useI18n();
  return (
    <main className="screen centered">
      <div className="santa-stage">
        <SantaPeek />
        <div className="card">
          <GiftDivider />
          <h1 className="display" style={{ fontSize: 32, margin: "6px 0", textAlign: "center" }}>{t.appTitle}</h1>
          <p className="muted" style={{ textAlign: "center" }}>{t.notConnected}</p>
        </div>
      </div>
    </main>
  );
}
