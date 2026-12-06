import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const sqlInit = readFileSync("supabase/migrations/20261205150000_init.sql", "utf8");
const sqlAudit = readFileSync("supabase/migrations/20261206143000_audit_fixes.sql", "utf8");

describe("anonymity and audit migrations", () => {
  it("locks assignments to the giver and enables RLS everywhere important", () => {
    for (const table of [
      "profiles",
      "profile_secrets",
      "groups",
      "group_members",
      "exclusions",
      "wishlist_items",
      "assignments",
      "messages",
      "elf_questions",
      "notification_log",
    ]) {
      expect(sqlInit).toContain(`alter table public.${table} enable row level security`);
      expect(sqlInit).toContain(`alter table public.${table} force row level security`);
    }
    expect(sqlInit).toContain("using (giver_id = (select auth.uid()))");
    expect(sqlInit).not.toMatch(/grant insert[^;]*assignments/i);
    expect(sqlInit).not.toMatch(/grant update[^;]*assignments/i);
    expect(sqlInit).toContain("revoke all on function public.apply_draw(uuid, jsonb) from public, anon, authenticated");
    expect(sqlInit).toContain("grant execute on function public.apply_draw(uuid, jsonb) to service_role");
  });

  it("enforces organizer-only progress/exclusions, locked group dates, private storage, and dedicated fairness table", () => {
    expect(sqlAudit).toContain("create policy exclusions_select on public.exclusions");
    expect(sqlAudit).toContain("using ((select private.is_organizer(group_id)))");
    expect(sqlAudit).toContain("revoke update on public.groups from authenticated");
    expect(sqlAudit).toContain("grant update (name, budget_kzt, wishlist_deadline) on public.groups to authenticated");
    expect(sqlAudit).toContain("not private.is_organizer(p_group_id)");
    expect(sqlAudit).toContain("create table if not exists public.group_fairness");
    expect(sqlAudit).toContain("alter table public.group_fairness force row level security");
    expect(sqlAudit).toContain("revoke all on public.group_fairness from public, anon, authenticated");
    expect(sqlAudit).toContain("create unique index if not exists groups_active_chat_uniq");
    expect(sqlAudit).toContain("early_reveal boolean not null default false");
    expect(sqlAudit).toContain("'gift-photos'");
    expect(sqlAudit).toContain("delete from storage.objects");
  });

  it("does not store a sender id on chat messages", () => {
    const start = sqlInit.indexOf("create table public.messages");
    const end = sqlInit.indexOf("create table public.elf_questions");
    const block = sqlInit.slice(start, end);
    expect(block).toContain("from_giver boolean");
    expect(block).not.toContain("sender");
    expect(block).not.toContain("giver_id");
    expect(block).not.toContain("user_id");
  });

  it("keeps client source free of server secrets and legacy /api/notify/message calls", () => {
    const app = readFileSync("src/App.tsx", "utf8");
    const chat = readFileSync("src/pages/Chat.tsx", "utf8");
    const group = readFileSync("src/pages/Group.tsx", "utf8");
    expect(app).not.toContain("SERVICE_ROLE");
    expect(app).not.toContain("TELEGRAM_BOT_TOKEN");
    expect(chat).not.toContain("/api/notify/message");
    expect(group).not.toContain("/api/notify/message");
    expect(app).not.toContain("/api/notify/message");
  });
});
