import type { SupabaseClient } from "@supabase/supabase-js";
import { httpError } from "./http.js";
import { BOT_TEXT, resolveUserLocale } from "./i18n.js";
import { notifyNewMessage } from "./notify.js";
import { sendTelegramMessage } from "./telegram-api.js";

export async function askElf(db: SupabaseClient, actorId: string, assignmentId: string, question: string): Promise<{ id: string }> {
  const clean = question.trim();
  if (clean.length < 2 || clean.length > 300) throw httpError(400, "Вопрос эльфу — от 2 до 300 символов");

  const { data: assignment } = await db
    .from("assignments")
    .select("id, group_id, giver_id, recipient_id")
    .eq("id", assignmentId)
    .maybeSingle();
  if (!assignment || assignment.giver_id !== actorId) throw httpError(403, "Спросить эльфа может только даритель");

  const { data: group } = await db.from("groups").select("name").eq("id", assignment.group_id).maybeSingle();
  const { data: row, error } = await db
    .from("elf_questions")
    .insert({ group_id: assignment.group_id, assignment_id: assignmentId, question: clean })
    .select("id")
    .single();
  if (error || !row) throw httpError(500, "Эльф не записал вопрос");

  const recipientLocale = await resolveUserLocale(db, assignment.recipient_id as string);
  const rt = BOT_TEXT[recipientLocale];

  // Mirror into anonymous chat so both parties see it there and Wrapped counts it accurately.
  await db.from("messages").insert({
    group_id: assignment.group_id,
    assignment_id: assignmentId,
    body: BOT_TEXT.ru.elfQuestionPrefix(clean),
    from_giver: true,
    kind: "elf",
  });

  const { data: secret } = await db
    .from("profile_secrets")
    .select("telegram_id")
    .eq("user_id", assignment.recipient_id)
    .maybeSingle();
  if (secret?.telegram_id) {
    const messageId = await sendTelegramMessage(
      secret.telegram_id as string,
      [
        rt.elfWhisperTitle,
        "",
        rt.elfWhisperIntro((group?.name as string | null) || "Secret Santa"),
        "",
        `«${clean}»`,
        "",
        rt.elfWhisperFooter,
      ].join("\n"),
    );
    if (messageId) await db.from("elf_questions").update({ telegram_message_id: String(messageId) }).eq("id", row.id);
  }

  return { id: row.id as string };
}

export async function answerElf(db: SupabaseClient, actorId: string, questionId: string, answer: string): Promise<void> {
  const clean = answer.trim();
  if (clean.length < 1 || clean.length > 500) throw httpError(400, "Ответ — до 500 символов");

  const { data: question } = await db
    .from("elf_questions")
    .select("id, status, group_id, assignment_id, assignments!inner(recipient_id)")
    .eq("id", questionId)
    .maybeSingle();
  const linked = question?.assignments as { recipient_id?: string } | { recipient_id?: string }[] | null;
  const recipientId = Array.isArray(linked) ? linked[0]?.recipient_id : linked?.recipient_id;
  if (!question || recipientId !== actorId) throw httpError(403, "На вопрос эльфа отвечает получатель");
  if (question.status === "answered") return;

  const { error } = await db
    .from("elf_questions")
    .update({ answer: clean, status: "answered", answered_at: new Date().toISOString() })
    .eq("id", questionId);
  if (error) throw httpError(500, "Не удалось сохранить ответ");

  const { data: message, error: messageError } = await db
    .from("messages")
    .insert({
      group_id: question.group_id,
      assignment_id: question.assignment_id,
      body: BOT_TEXT.ru.elfAnswerPrefix(clean),
      from_giver: false,
      kind: "elf",
    })
    .select("id")
    .single();
  if (messageError || !message) return;
  try {
    await notifyNewMessage(db, message.id as string, actorId);
  } catch (notifyError) {
    console.error("elf notify", notifyError instanceof Error ? notifyError.message : "error");
  }
}

export async function answerElfByReply(telegramUserId: string, replyMessageId: string, text: string): Promise<boolean> {
  const { admin } = await import("./supabase.js");
  const db = admin();
  const { data: secret } = await db.from("profile_secrets").select("user_id").eq("telegram_id", telegramUserId).maybeSingle();
  if (!secret?.user_id) return false;
  const { data: question } = await db
    .from("elf_questions")
    .select("id")
    .eq("telegram_message_id", replyMessageId)
    .eq("status", "pending")
    .maybeSingle();
  if (!question?.id) return false;
  await answerElf(db, secret.user_id as string, question.id as string, text);
  return true;
}
