import { FormEvent, useState } from "react";
import { useNavigate } from "react-router-dom";
import { api } from "../lib/api";
import { useAuth } from "../lib/auth";
import { supabase } from "../lib/supabase";
import { Top } from "../components/ui";

export function ProfilePage() {
  const { session, profile, refreshProfile, signOut } = useAuth();
  const navigate = useNavigate();
  const [name, setName] = useState(profile?.display_name ?? "");
  const [phrase, setPhrase] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const email = session?.user.email ?? "";
  const telegram = email.endsWith("@users.secretsanta.invalid");

  async function save(event: FormEvent) {
    event.preventDefault();
    if (!supabase || !session) return;
    setBusy(true);
    setError(null);
    const { error: updateError } = await supabase.from("profiles").update({ display_name: name.trim() }).eq("id", session.user.id);
    setBusy(false);
    if (updateError) setError(updateError.message);
    else await refreshProfile();
  }

  async function remove() {
    setBusy(true);
    setError(null);
    try {
      await api("/api/account/delete", {});
      await signOut();
      navigate("/login", { replace: true });
    } catch (deleteError) {
      setError(deleteError instanceof Error ? deleteError.message : "Не удалось удалить");
      setBusy(false);
    }
  }

  return (
    <main className="screen">
      <Top title="Профиль" back />
      <h1 className="display" style={{ fontSize: 42 }}>{profile?.display_name || "Участник"}</h1>
      <p className="muted">{telegram ? "Вход через Telegram" : email || "Почта не указана"}</p>
      <form onSubmit={save} className="card">
        <label className="field" style={{ marginTop: 0 }}>
          <span>Имя</span>
          <input required minLength={1} maxLength={80} value={name} onChange={(event) => setName(event.target.value)} />
        </label>
        <button className="btn btn-gold" style={{ marginTop: 12 }} disabled={busy} type="submit">Сохранить</button>
      </form>
      <button
        type="button"
        className="btn btn-ghost"
        style={{ marginTop: 12 }}
        onClick={async () => {
          await signOut();
          navigate("/login", { replace: true });
        }}
      >
        Выйти
      </button>
      <div className="card" style={{ marginTop: 18 }}>
        <strong>Удалить аккаунт</strong>
        <p className="muted">Сотрём имя, почту, Telegram и вишлисты. Если жеребьёвка уже была, в группе останется «Удалённый участник», без контактов.</p>
        <label className="field">
          <span>Введите УДАЛИТЬ</span>
          <input value={phrase} onChange={(event) => setPhrase(event.target.value)} />
        </label>
        <button type="button" className="btn btn-danger" disabled={busy || phrase !== "УДАЛИТЬ"} onClick={remove}>
          Удалить навсегда
        </button>
      </div>
      {error ? <div className="banner" style={{ marginTop: 12 }}>{error}</div> : null}
    </main>
  );
}
