import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import type { Session } from "@supabase/supabase-js";
import { supabase } from "./supabase";

export type Profile = {
  id: string;
  display_name: string;
  avatar_url: string | null;
  locale: string;
  is_demo: boolean;
};

type AuthValue = {
  session: Session | null;
  profile: Profile | null;
  booting: boolean;
  authError: string | null;
  refreshProfile: () => Promise<void>;
  signOut: () => Promise<void>;
};

const AuthContext = createContext<AuthValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [booting, setBooting] = useState(true);
  const [authError, setAuthError] = useState<string | null>(null);

  useEffect(() => {
    const client = supabase;
    if (!client) {
      setBooting(false);
      return;
    }
    let alive = true;
    client.auth.getSession().then(async ({ data }) => {
      if (!alive) return;
      if (data.session) {
        setSession(data.session);
        setBooting(false);
        return;
      }
      const initData = window.Telegram?.WebApp?.initData;
      if (!initData) {
        setBooting(false);
        return;
      }
      try {
        const response = await fetch("/api/auth/telegram", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ initData }),
        });
        const json = (await response.json()) as { token_hash?: string; error?: string };
        if (!response.ok || !json.token_hash) throw new Error(json.error || "Не удалось войти через Telegram");
        const { error } = await client.auth.verifyOtp({ token_hash: json.token_hash, type: "email" });
        if (error) throw error;
      } catch (error) {
        if (alive) setAuthError(error instanceof Error ? error.message : "Ошибка входа");
      } finally {
        if (alive) setBooting(false);
      }
    });

    const { data: sub } = client.auth.onAuthStateChange((_event, next) => {
      setSession(next);
    });
    return () => {
      alive = false;
      sub.subscription.unsubscribe();
    };
  }, []);

  useEffect(() => {
    const client = supabase;
    if (!client || !session) {
      setProfile(null);
      return;
    }
    let alive = true;
    client
      .from("profiles")
      .select("id, display_name, avatar_url, locale, is_demo")
      .eq("id", session.user.id)
      .single()
      .then(({ data }) => {
        if (alive && data) setProfile(data as Profile);
      });
    return () => {
      alive = false;
    };
  }, [session]);

  const value = useMemo<AuthValue>(
    () => ({
      session,
      profile,
      booting,
      authError,
      refreshProfile: async () => {
        if (!supabase || !session) return;
        const { data } = await supabase
          .from("profiles")
          .select("id, display_name, avatar_url, locale, is_demo")
          .eq("id", session.user.id)
          .single();
        if (data) setProfile(data as Profile);
      },
      signOut: async () => {
        await supabase?.auth.signOut();
        setSession(null);
        setProfile(null);
      },
    }),
    [session, profile, booting, authError],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthValue {
  const value = useContext(AuthContext);
  if (!value) throw new Error("AuthProvider missing");
  return value;
}
