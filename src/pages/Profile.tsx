import { FormEvent, useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { api } from "../lib/api";
import { useAuth } from "../lib/auth";
import { safeName } from "../lib/format";
import { normalizeLocale, useI18n, type Locale } from "../lib/i18n";
import { supabase } from "../lib/supabase";
import { Avatar, Top, useToast } from "../components/ui";

export function ProfilePage() {
  const { session, profile, refreshProfile, signOut } = useAuth();
  const { locale, setLocaleOverride, t } = useI18n();
  const navigate = useNavigate();
  const toast = useToast();
  const [name, setName] = useState(profile ? safeName(profile.display_name, session?.user.id, locale) : "");
  const [loc, setLoc] = useState<Locale>(normalizeLocale(profile?.locale || locale));
  const [phrase, setPhrase] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const email = session?.user.email ?? "";
  const telegram = email.endsWith("@users.secretsanta.invalid");

  useEffect(() => {
    if (profile) {
      const nextLoc = normalizeLocale(profile.locale);
      setName(safeName(profile.display_name, session?.user.id, nextLoc));
      setLoc(nextLoc);
    }
  }, [profile, session?.user.id]);

  async function switchLocale(nextRaw: string) {
    const next = normalizeLocale(nextRaw);
    setLoc(next);
    setLocaleOverride(next);
    if (!supabase || !session) return;
    const { error: updateError } = await supabase
      .from("profiles")
      .update({ locale: next })
      .eq("id", session.user.id);
    if (updateError) setError(updateError.message);
    else await refreshProfile();
  }

  async function save(event: FormEvent) {
    event.preventDefault();
    if (!supabase || !session) return;
    setBusy(true);
    setError(null);
    const { error: updateError } = await supabase
      .from("profiles")
      .update({ display_name: name.trim(), locale: loc })
      .eq("id", session.user.id);
    setBusy(false);
    if (updateError) setError(updateError.message);
    else {
      setLocaleOverride(loc);
      await refreshProfile();
      toast(t.profileSaved);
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
      setError(deleteError instanceof Error ? deleteError.message : t.deleteErr);
      setBusy(false);
    }
  }

  const display = profile ? safeName(profile.display_name, session?.user.id, locale) : t.participant;
  const confirmOk = phrase.trim().toUpperCase() === t.deleteConfirmWord || phrase.trim().toUpperCase() === "УДАЛИТЬ";

  return (
    <main className="screen">
      <Top title={t.profile} back />

      <div className="card" style={{ marginTop: 8 }}>
        <div className="row" style={{ gap: 14 }}>
          <Avatar name={display} url={profile?.avatar_url} size={56} seed={session?.user.id} />
          <div>
            <h1 className="display" style={{ fontSize: 26, margin: 0 }}>{display}</h1>
            <p className="muted" style={{ margin: "2px 0 0" }}>
              {telegram ? t.telegramAccount : email}
            </p>
          </div>
        </div>

        <form onSubmit={save} className="subpanel">
          <label className="field" style={{ marginTop: 0 }}>
            <span>{t.nameForOthers}</span>
            <input required minLength={1} maxLength={80} value={name} onChange={(event) => setName(event.target.value)} />
          </label>
          <label className="field">
            <span>{t.languageLabel}</span>
            <select value={loc} onChange={(event) => void switchLocale(event.target.value)}>
              <option value="ru">Русский</option>
              <option value="kk">Қазақша</option>
              <option value="en">English</option>
            </select>
          </label>
          <button className="btn btn-pine" style={{ marginTop: 12 }} disabled={busy} type="submit">
            {t.save}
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
          {t.signOut}
        </button>
      </div>

      <div className="card" style={{ marginTop: 12 }}>
        <strong style={{ color: "var(--danger)" }}>{t.deleteAccountTitle}</strong>
        <p className="muted">{t.deleteAccountDesc}</p>
        <label className="field">
          <span>{t.deleteConfirmLabel}</span>
          <input value={phrase} onChange={(event) => setPhrase(event.target.value)} placeholder={t.deleteConfirmWord} />
        </label>
        <button type="button" className="btn btn-danger" style={{ marginTop: 12 }} disabled={busy || !confirmOk} onClick={remove}>
          {t.deleteForever}
        </button>
      </div>

      {error ? <div className="banner">{error}</div> : null}
    </main>
  );
}
