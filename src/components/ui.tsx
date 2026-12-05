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

export function Garland() {
  return (
    <div className="garland" aria-hidden="true">
      {Array.from({ length: 9 }, (_, index) => (
        <span key={index} className="bulb" />
      ))}
    </div>
  );
}

export function Snow() {
  const flakes = Array.from({ length: 18 }, (_, index) => ({
    id: index,
    left: `${(index * 53) % 100}%`,
    delay: `${(index % 7) * 0.7}s`,
    duration: `${8 + (index % 5)}s`,
    size: `${10 + (index % 4) * 3}px`,
  }));
  return (
    <div className="snow" aria-hidden="true">
      {flakes.map((flake) => (
        <span
          key={flake.id}
          className="flake"
          style={{ left: flake.left, animationDelay: flake.delay, animationDuration: flake.duration, fontSize: flake.size }}
        >
          {flake.id % 3 === 0 ? "❄" : "·"}
        </span>
      ))}
    </div>
  );
}

export function Avatar({ name, url, size = 36 }: { name: string; url?: string | null; size?: number }) {
  const letter = name.trim().slice(0, 1).toUpperCase() || "?";
  const hue = [...name].reduce((sum, char) => sum + char.charCodeAt(0), 0) % 360;
  if (url) {
    return <img className="avatar" src={url} alt="" width={size} height={size} style={{ width: size, height: size }} />;
  }
  return (
    <span className="avatar" style={{ width: size, height: size, background: `hsl(${hue} 42% 32%)` }}>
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
          ←
        </button>
      ) : (
        <span />
      )}
      <strong>{title}</strong>
      <Link to="/me" className="icon-btn" aria-label="Профиль">
        Я
      </Link>
    </header>
  );
}

export function Splash() {
  return (
    <div className="center-screen">
      <div>
        <div className="display" style={{ fontSize: 48 }}>✦</div>
        <p className="muted">Зажигаем огни…</p>
      </div>
    </div>
  );
}

export function SetupScreen() {
  return (
    <main className="screen">
      <p className="eyebrow">Нужна настройка</p>
      <h1 className="display" style={{ fontSize: 48, margin: "8px 0" }}>Тайный Санта</h1>
      <div className="card">
        <p>В сборке нет адреса Supabase. Добавьте в окружение Vercel и пересоберите:</p>
        <p className="mono">VITE_SUPABASE_URL{"\n"}VITE_SUPABASE_ANON_KEY</p>
        <p className="muted">Сервисный ключ и токен бота туда класть не нужно — только в серверные переменные.</p>
      </div>
    </main>
  );
}
