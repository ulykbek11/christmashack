import type { User } from "@supabase/supabase-js";
import { admin, userClient } from "./supabase.js";
import { httpError } from "./http.js";

export async function deleteAccount(token: string, user: User): Promise<void> {
  const scoped = userClient(token);
  const { data, error } = await scoped.rpc("wipe_my_data");
  if (error) throw httpError(400, error.message || "Не удалось удалить данные");

  const db = admin();
  if (data === true) {
    const { error: deleteError } = await db.auth.admin.deleteUser(user.id);
    if (deleteError) throw httpError(500, "Данные стёрты, но аккаунт не удалился. Напишите организаторам хакатона.");
    return;
  }

  const { error: updateError } = await db.auth.admin.updateUserById(user.id, {
    email: `deleted+${user.id}@deleted.invalid`,
    user_metadata: {},
    ban_duration: "876000h",
  });
  if (updateError) console.error("anonymize auth", updateError.message);
  await db.auth.admin.signOut(token, "global");
}
