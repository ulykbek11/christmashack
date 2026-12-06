import { FormEvent, useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { api } from "../lib/api";
import { useAuth } from "../lib/auth";
import { safeName } from "../lib/format";
import { supabase } from "../lib/supabase";
import { Avatar, Top, useToast } from "../components/ui";

export function ProfilePage() {
  const { session, profile, refreshProfile, signOut } = useAuth();
  const navigate = useNavigate();
  const toast = useToast();
  const [name, setName] = useState(profile ? safeName(profile.display_name, session?.user.id) : "");
  const [locale, setLocale] = useState(profile?.locale || "ru");
  const [phrase, setPhrase] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const email = session?.user.email ?? "";
  const telegram = email.endsWith("@users.secretsanta.invalid");

  useEffect(() => {
    if (profile) {
      setName(safeName(profile.display_name, session?.user.id));
      setLocale(profile.locale || "ru");
    }
  }, [profile, session?.user.id]);

  async function save(event: FormEvent) {
    event.preventDefault();
    if (!supabase || !session) return;
    setBusy(true);
    setError(null);
    const { error: updateError } = await supabase
      .from("profiles")
      .update({ display_name: name.trim(), locale })
      .eq("id", session.user.id);
    setBusy(false);
    if (updateError) setError(updateError.message);
    else {
      await refreshProfile();
      toast("Профиль сохранён");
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

  const display = profile ? safeName(profile.display_name, session?.user.id) : "Участник";

  return (
    <main className="screen">
      <Top title="Профиль" back />

      <div className="card" style={{ marginTop: 8 }}>
        <div className="row" style={{ gap: 14 }}>
          <Avatar name={display} url={profile?.avatar_url} size={56} seed={session?.user.id} />
          <div>
            <h1 className="display" style={{ fontSize: 26, margin: 0 }}>{display}</h1>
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
          <label className="field">
            <span>Язык уведомлений</span>
            <select value={locale} onChange={(event) => setLocale(event.target.value)}>
              <option value="ru">Русский</option>
              <option value="kk">Қазақша</option>
              <option value="en">English</option>
            </select>
          </label>
          <button className="btn btn-pine" style={{ marginTop: 12 }} disabled={busy} type="submit">
            Сохранить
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

      <div className="card" style={{ marginTop: 12 }}>
        <strong style={{ color: "var(--danger)" }}>Удалить аккаунт</strong>
        <p className="muted">
          До жеребьёвки аккаунт удаляется полностью. Если вы уже участвуете в активной или завершённой игре, имя и контакты обезличиваются («Удалённый участник»), чтобы не нарушить пары.
        </p>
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
