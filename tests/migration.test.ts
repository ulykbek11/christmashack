import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const sql = readFileSync("supabase/migrations/20261205150000_init.sql", "utf8");

describe("anonymity migration", () => {
  it("locks assignments to the giver and enables RLS everywhere important", () => {
    for (const table of ["profiles", "profile_secrets", "groups", "group_members", "exclusions", "wishlist_items", "assignments", "messages", "elf_questions", "notification_log"]) {
      expect(sql).toContain(`alter table public.${table} enable row level security`);
      expect(sql).toContain(`alter table public.${table} force row level security`);
    }
    expect(sql).toContain("using (giver_id = (select auth.uid()))");
    expect(sql).not.toMatch(/grant insert[^;]*assignments/i);
    expect(sql).not.toMatch(/grant update[^;]*assignments/i);
    expect(sql).toContain("revoke all on function public.apply_draw(uuid, jsonb) from public, anon, authenticated");
    expect(sql).toContain("grant execute on function public.apply_draw(uuid, jsonb) to service_role");
  });

  it("does not store a sender id on chat messages", () => {
    const start = sql.indexOf("create table public.messages");
    const end = sql.indexOf("create table public.elf_questions");
    const block = sql.slice(start, end);
    expect(block).toContain("from_giver boolean");
    expect(block).not.toContain("sender");
    expect(block).not.toContain("giver_id");
    expect(block).not.toContain("user_id");
  });

  it("keeps client source free of server secrets", () => {
    const app = readFileSync("src/App.tsx", "utf8");
    expect(app).not.toContain("SERVICE_ROLE");
    expect(app).not.toContain("TELEGRAM_BOT_TOKEN");
  });
});
