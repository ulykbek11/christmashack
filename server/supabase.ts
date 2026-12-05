import { createClient, type SupabaseClient, type User } from "@supabase/supabase-js";
import type { VercelRequest } from "@vercel/node";
import { bearer, httpError } from "./http.js";

export function supabaseUrl(): string {
  const url = process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL;
  if (!url) throw httpError(500, "Сервер ещё не настроен: нет SUPABASE_URL");
  return url;
}

export function supabaseAnonKey(): string {
  const key = process.env.SUPABASE_ANON_KEY || process.env.VITE_SUPABASE_ANON_KEY;
  if (!key) throw httpError(500, "Сервер ещё не настроен: нет SUPABASE_ANON_KEY");
  return key;
}

export function admin(): SupabaseClient {
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!key) throw httpError(500, "Сервер ещё не настроен: нет SUPABASE_SERVICE_ROLE_KEY");
  return createClient(supabaseUrl(), key, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

export function userClient(token: string): SupabaseClient {
  return createClient(supabaseUrl(), supabaseAnonKey(), {
    global: { headers: { Authorization: `Bearer ${token}` } },
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

export async function requireUser(req: VercelRequest): Promise<User> {
  const token = bearer(req);
  const { data, error } = await admin().auth.getUser(token);
  if (error || !data.user) throw httpError(401, "Сессия истекла, войдите снова");
  return data.user;
}
