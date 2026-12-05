type TelegramResult<T> = { ok: boolean; result?: T; description?: string };

export function botToken(): string | null {
  return process.env.TELEGRAM_BOT_TOKEN?.trim() || null;
}

export function botUsername(): string {
  return (process.env.TELEGRAM_BOT_USERNAME || process.env.VITE_BOT_USERNAME || "santahackathonbot").trim().replace(/^@/, "");
}

export function webAppUrl(): string {
  return (process.env.WEBAPP_URL || "").trim().replace(/\/$/, "");
}

export async function telegramMethod<T>(method: string, body: Record<string, unknown>): Promise<T | null> {
  const token = botToken();
  if (!token) return null;
  const response = await fetch(`https://api.telegram.org/bot${token}/${method}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  const json = (await response.json().catch(() => null)) as TelegramResult<T> | null;
  if (!json?.ok) {
    console.error("telegram", method, json?.description || response.status);
    return null;
  }
  return json.result ?? null;
}

export async function sendTelegramMessage(chatId: string | number, text: string): Promise<number | null> {
  const result = await telegramMethod<{ message_id: number }>("sendMessage", {
    chat_id: chatId,
    text: text.slice(0, 3900),
    disable_web_page_preview: true,
  });
  return result?.message_id ?? null;
}

export function telegramInviteLink(code: string): string {
  const short = process.env.TELEGRAM_WEBAPP_SHORT_NAME;
  if (short) return `https://t.me/${botUsername()}/${short}?startapp=${code}`;
  return `https://t.me/${botUsername()}?startapp=${code}`;
}
