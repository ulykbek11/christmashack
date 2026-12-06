import { createClient, type SupabaseClient } from "@supabase/supabase-js";

const url = import.meta.env.VITE_SUPABASE_URL;
const key = import.meta.env.VITE_SUPABASE_ANON_KEY;

export const supabaseConfigured = Boolean(url && key);

export const supabase: SupabaseClient | null = supabaseConfigured
  ? createClient(url, key, {
      auth: {
        persistSession: true,
        autoRefreshToken: true,
        detectSessionInUrl: true,
      },
    })
  : null;

function isTransientError(err: unknown): boolean {
  if (!err) return false;
  const msg =
    err instanceof Error
      ? err.message
      : typeof err === "object" && "message" in err
        ? String((err as { message?: unknown }).message ?? "")
        : String(err);
  return /timeout|timed out|failed to fetch|network|fetch|503|502|504|aborted/i.test(msg);
}

export async function withRetry<T>(task: () => PromiseLike<T>, retries = 2): Promise<T> {
  let attempt = 0;
  while (true) {
    try {
      const result = await task();
      if (
        result &&
        typeof result === "object" &&
        "error" in result &&
        (result as { error: unknown }).error &&
        attempt < retries &&
        isTransientError((result as { error: unknown }).error)
      ) {
        attempt += 1;
        await new Promise((resolve) => window.setTimeout(resolve, attempt * 600));
        continue;
      }
      return result;
    } catch (error) {
      if (attempt >= retries || !isTransientError(error)) throw error;
      attempt += 1;
      await new Promise((resolve) => window.setTimeout(resolve, attempt * 600));
    }
  }
}
