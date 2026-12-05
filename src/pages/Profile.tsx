import { FormEvent, useState } from "react";
import { useNavigate } from "react-router-dom";
import { api } from "../lib/api";
import { useAuth } from "../lib/auth";
import { supabase } from "../lib/supabase";
import { Avatar, Holly, Top, useToast } from "../components/ui";

export function ProfilePage() {
  const { session, profile, refreshProfile, signOut } = useAuth();
  const navigate = useNavigate();
  const toast = useToast();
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
    else {
      await refreshProfile();
      toast("Имя сохранено");
    }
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

      <div className="card card-snow" style={{ marginTop: 8 }}>
        <Holly className="holly-tl" />
        <Holly className="holly-br" />
        <div className="row" style={{ gap: 14 }}>
          <Avatar name={profile?.display_name || "У"} url={profile?.avatar_url} size={60} />
          <div>
            <h1 className="display" style={{ fontSize: 26, margin: 0 }}>{profile?.display_name || "Участник"}</h1>
            <p className="muted" style={{ margin: "2px 0 0" }}>
              {telegram ? "Аккаунт Telegram" : email}
            </p>
          </div>
        </div>

        <form onSubmit={save} className="subpanel">
          <label className="field" style={{ marginTop: 0 }}>
            <span>Имя для других участников</span>
            <input required minLength={1} maxLength={80} value={name} onChange={(event) => setName(event.target.value)} />
          </label>
          <button className="btn btn-pine" style={{ marginTop: 12 }} disabled={busy} type="submit">
            Сохранить имя
          </button>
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
          Выйти из аккаунта
        </button>
      </div>

      <div className="card" style={{ marginTop: 14 }}>
        <strong style={{ color: "var(--danger)" }}>Удалить аккаунт</strong>
        <p className="muted">Имя, контакты и вишлисты будут полностью стёрты.</p>
        <label className="field">
          <span>Введите слово УДАЛИТЬ для подтверждения</span>
          <input value={phrase} onChange={(event) => setPhrase(event.target.value)} placeholder="УДАЛИТЬ" />
        </label>
        <button type="button" className="btn btn-danger" style={{ marginTop: 12 }} disabled={busy || phrase !== "УДАЛИТЬ"} onClick={remove}>
          Удалить навсегда
        </button>
      </div>

      {error ? <div className="banner">{error}</div> : null}
    </main>
  );
}
