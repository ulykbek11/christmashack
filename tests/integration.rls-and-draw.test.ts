import { createHash, randomUUID } from "node:crypto";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { describe, expect, it } from "vitest";
import { getMyDelivery, getRecipientDelivery, markGiftShipped, saveMyDelivery } from "../server/delivery";
import { createGroupServer, getFairInfo, performDraw, revealGroup } from "../server/draw-service";
import { createGroupPool, deleteGroupPool, pledgeGroupPool, setPoolContributionStatus, toggleGroupPoolClosed } from "../server/pool";
import { uploadGiftPhoto } from "../server/storage";
import { buildGroupNameMap } from "../shared/names";

type TableRow = Record<string, unknown>;

/**
 * In-memory Postgres + RLS harness mirroring the constraints in
 * 20261205150000_init.sql and 20261206143000_audit_fixes.sql so
 * integration behavior runs deterministically in CI and locally.
 */
function createRlsTestHarness() {
  const tables: Record<string, TableRow[]> = {
    profiles: [],
    profile_secrets: [],
    groups: [],
    group_members: [],
    exclusions: [],
    assignments: [],
    wishlist_items: [],
    messages: [],
    elf_questions: [],
    notification_log: [],
    group_fairness: [],
    group_delivery_preferences: [],
    group_pools: [],
    group_pool_contributions: [],
  };

  function makeQuery(table: string, actorId: string | null) {
    let filters: ((row: TableRow) => boolean)[] = [];
    let pendingInsert: TableRow[] | null = null;
    let pendingUpdate: TableRow | null = null;
    let pendingDelete = false;
    let isUpsert = false;

    const api = {
      select(_cols = "*") {
        return api;
      },
      eq(col: string, val: unknown) {
        filters.push((row) => row[col] === val);
        return api;
      },
      is(col: string, val: unknown) {
        filters.push((row) => row[col] === val);
        return api;
      },
      not(col: string, op: string, val: unknown) {
        if (op === "is" && val === null) {
          filters.push((row) => row[col] !== null && row[col] !== undefined);
        }
        return api;
      },
      in(col: string, vals: unknown[]) {
        const set = new Set(vals);
        filters.push((row) => set.has(row[col]));
        return api;
      },
      order() {
        return api;
      },
      limit() {
        return api;
      },
      insert(rows: TableRow | TableRow[]) {
        pendingInsert = Array.isArray(rows) ? rows : [rows];
        return api;
      },
      upsert(rows: TableRow | TableRow[]) {
        isUpsert = true;
        pendingInsert = Array.isArray(rows) ? rows : [rows];
        return api;
      },
      update(patch: TableRow) {
        pendingUpdate = patch;
        return api;
      },
      delete() {
        pendingDelete = true;
        return api;
      },
      async maybeSingle() {
        const res = await exec();
        return { data: res.data?.[0] ?? null, error: res.error };
      },
      async single() {
        const res = await exec();
        return { data: res.data?.[0] ?? null, error: res.error };
      },
      then<TResult1 = { data: TableRow[]; error: { message: string } | null }>(
        onfulfilled?: ((value: { data: TableRow[]; error: { message: string } | null }) => TResult1 | PromiseLike<TResult1>) | null,
      ) {
        return exec().then(onfulfilled ?? undefined);
      },
    };

    function isOrganizer(groupId: unknown, uid: string): boolean {
      const g = tables.groups.find((r) => r.id === groupId);
      return Boolean(g && g.organizer_id === uid);
    }

    function applySelectRls(rows: TableRow[]): TableRow[] {
      if (actorId === null) return rows; // service_role
      if (table === "assignments") {
        // RLS: giver_id = auth.uid() ONLY (never recipient, never organizer for other pairs, never stranger)
        return rows.filter((r) => r.giver_id === actorId);
      }
      if (table === "exclusions") {
        // RLS: organizer only
        return rows.filter((r) => isOrganizer(r.group_id, actorId));
      }
      if (table === "group_fairness" || table === "notification_log") {
        return [];
      }
      if (table === "group_delivery_preferences") {
        return rows.filter((r) => r.user_id === actorId);
      }
      if (table === "group_pools" || table === "group_pool_contributions") {
        return rows.filter((r) => tables.group_members.some((m) => m.group_id === r.group_id && m.user_id === actorId));
      }
      if (table === "groups") {
        return rows.filter((g) => tables.group_members.some((m) => m.group_id === g.id && m.user_id === actorId));
      }
      return rows;
    }

    async function exec(): Promise<{ data: TableRow[]; error: { message: string } | null }> {
      if (pendingInsert) {
        const insertedRows: TableRow[] = [];
        for (const item of pendingInsert) {
          if (table === "group_fairness" && isUpsert) {
            const idx = tables.group_fairness.findIndex((r) => r.group_id === item.group_id);
            if (idx >= 0) {
              tables.group_fairness[idx] = { ...tables.group_fairness[idx], ...item };
              insertedRows.push(tables.group_fairness[idx]);
            } else {
              const row = { ...item };
              tables.group_fairness.push(row);
              insertedRows.push(row);
            }
          } else if (table === "group_delivery_preferences" && isUpsert) {
            const idx = tables.group_delivery_preferences.findIndex(
              (r) => r.group_id === item.group_id && r.user_id === item.user_id,
            );
            if (idx >= 0) {
              tables.group_delivery_preferences[idx] = { ...tables.group_delivery_preferences[idx], ...item };
              insertedRows.push(tables.group_delivery_preferences[idx]);
            } else {
              const row = { id: item.id ?? randomUUID(), ...item };
              tables.group_delivery_preferences.push(row);
              insertedRows.push(row);
            }
          } else if (table === "group_pool_contributions" && isUpsert) {
            const idx = tables.group_pool_contributions.findIndex(
              (r) => r.pool_id === item.pool_id && r.user_id === item.user_id,
            );
            if (idx >= 0) {
              tables.group_pool_contributions[idx] = { ...tables.group_pool_contributions[idx], ...item };
              insertedRows.push(tables.group_pool_contributions[idx]);
            } else {
              const row = { id: item.id ?? randomUUID(), ...item };
              tables.group_pool_contributions.push(row);
              insertedRows.push(row);
            }
          } else {
            const row = { id: item.id ?? randomUUID(), ...item };
            tables[table].push(row);
            insertedRows.push(row);
          }
        }
        return { data: insertedRows, error: null };
      }
      if (pendingDelete) {
        const deleted = tables[table].filter((row) => filters.every((f) => f(row)));
        tables[table] = tables[table].filter((row) => !filters.every((f) => f(row)));
        return { data: deleted, error: null };
      }
      if (pendingUpdate) {
        if (actorId !== null && table === "groups") {
          if ("gift_date" in pendingUpdate || "draw_at" in pendingUpdate) {
            return { data: [], error: { message: "permission denied for column on groups" } };
          }
        }
        const matched = tables[table].filter((row) => filters.every((f) => f(row)));
        for (const row of matched) Object.assign(row, pendingUpdate);
        return { data: matched, error: null };
      }
      const matched = tables[table].filter((row) => filters.every((f) => f(row)));
      return { data: applySelectRls(matched), error: null };
    }

    return api;
  }

  function asRole(actorId: string | null): SupabaseClient {
    return {
      from: (table: string) => makeQuery(table, actorId),
      rpc: async (fn: string, params: Record<string, unknown>) => {
        if (fn === "group_progress") {
          const gid = params.p_group_id as string;
          const g = tables.groups.find((r) => r.id === gid);
          if (!actorId || !g || g.organizer_id !== actorId) {
            return { data: null, error: { message: "Прогресс группы видит только организатор" } };
          }
          return {
            data: {
              members: tables.group_members.filter((m) => m.group_id === gid).length,
              with_wishlist: 0,
              bought: 0,
              received: 0,
              status: g.status,
            },
            error: null,
          };
        }
        if (fn === "apply_draw") {
          if (actorId !== null) return { data: null, error: { message: "forbidden" } };
          const gid = params.p_group_id as string;
          const pairs = params.p_pairs as { giver: string; recipient: string }[];
          const g = tables.groups.find((r) => r.id === gid);
          if (!g) return { data: null, error: { message: "group_not_found" } };
          if (g.status !== "gathering") return { data: null, error: { message: "already_drawn" } };
          const memberIds = tables.group_members.filter((m) => m.group_id === gid).map((m) => m.user_id as string);
          if (memberIds.length < 2) return { data: null, error: { message: "too_few" } };
          if (!Array.isArray(pairs) || pairs.length !== memberIds.length) {
            return { data: null, error: { message: "pair_count" } };
          }
          const givers = new Set<string>();
          const recips = new Set<string>();
          for (const pair of pairs) {
            if (pair.giver === pair.recipient) return { data: null, error: { message: "self_pair" } };
            if (!memberIds.includes(pair.giver) || !memberIds.includes(pair.recipient)) {
              return { data: null, error: { message: "not_member" } };
            }
            const hit = tables.exclusions.some(
              (e) =>
                e.group_id === gid &&
                ((e.user_a === pair.giver && e.user_b === pair.recipient) ||
                  (e.user_b === pair.giver && e.user_a === pair.recipient)),
            );
            if (hit) return { data: null, error: { message: "exclusion_hit" } };
            if (givers.has(pair.giver) || recips.has(pair.recipient)) {
              return { data: null, error: { message: "duplicate_pair" } };
            }
            givers.add(pair.giver);
            recips.add(pair.recipient);
          }
          for (const pair of pairs) {
            tables.assignments.push({
              id: randomUUID(),
              group_id: gid,
              giver_id: pair.giver,
              recipient_id: pair.recipient,
              bought_at: null,
              received_at: null,
            });
          }
          g.status = "drawn";
          return { data: null, error: null };
        }
        return { data: null, error: { message: `unknown rpc ${fn}` } };
      },
      storage: {
        from: () => ({
          createBucket: async () => ({ error: null }),
          createSignedUrl: async (path: string) => ({ data: { signedUrl: `https://signed.local/${path}?token=abc` }, error: null }),
        }),
      },
    } as unknown as SupabaseClient;
  }

  return { tables, service: asRole(null), asUser: (uid: string) => asRole(uid) };
}

describe("integration: RLS isolation, apply_draw exclusions & IMPOSSIBLE, early_reveal, group fallback names", () => {
  it("prevents outsider and organizer from reading other assignments or exclusions, and honors exclusions in apply_draw", async () => {
    const h = createRlsTestHarness();
    const orgId = "u-org";
    const aliceId = "u-alice";
    const bobId = "u-bob";
    const carolId = "u-carol";
    const strangerId = "u-stranger";
    const groupId = "g-1";

    const seed = "deadbeefdeadbeefdeadbeefdeadbeef";
    const commit = createHash("sha256").update(seed).digest("hex");

    h.tables.profiles.push(
      { id: orgId, display_name: "Организатор", locale: "ru" },
      { id: aliceId, display_name: ".", locale: "ru" },
      { id: bobId, display_name: "---", locale: "ru" },
      { id: carolId, display_name: "Карол", locale: "ru" },
      { id: strangerId, display_name: "Чужой", locale: "ru" },
    );
    h.tables.groups.push({
      id: groupId,
      name: "Тест",
      budget_kzt: 10000,
      gift_date: "2099-12-31",
      revealed_at: null,
      early_reveal: false,
      organizer_id: orgId,
      status: "gathering",
      telegram_chat_id: null,
      share_token: null,
      is_demo: false,
      fair_commit: commit,
    });
    h.tables.group_fairness.push({ group_id: groupId, fair_seed: seed, fair_commit: commit });
    h.tables.group_members.push(
      { group_id: groupId, user_id: orgId, joined_at: "2026-12-01T00:00:00Z" },
      { group_id: groupId, user_id: aliceId, joined_at: "2026-12-01T00:01:00Z" },
      { group_id: groupId, user_id: bobId, joined_at: "2026-12-01T00:02:00Z" },
      { group_id: groupId, user_id: carolId, joined_at: "2026-12-01T00:03:00Z" },
    );
    h.tables.exclusions.push({ id: "ex-1", group_id: groupId, user_a: orgId, user_b: aliceId });

    // Pre-draw fair commitment comes from group_fairness, never notification_log
    const preFair = await getFairInfo(h.service, groupId, aliceId);
    expect(preFair.commitmentHash).toBe(commit);
    expect(preFair.seed).toBeNull();
    expect(h.tables.notification_log).toHaveLength(0);

    // Direct apply_draw violating exclusion MUST be rejected
    const badApply = await h.service.rpc("apply_draw", {
      p_group_id: groupId,
      p_pairs: [
        { giver: orgId, recipient: aliceId },
        { giver: aliceId, recipient: bobId },
        { giver: bobId, recipient: carolId },
        { giver: carolId, recipient: orgId },
      ],
    });
    expect(badApply.error?.message).toContain("exclusion_hit");

    // Server draw runs cleanly and respects exclusion
    const drawn = await performDraw(h.service, groupId, orgId);
    expect(drawn.ok).toBe(true);
    expect(drawn.exclusions[0]?.respected).toBe(true);
    expect(h.tables.assignments).toHaveLength(4);

    // Stranger sees 0 assignments & 0 exclusions & cannot access group_progress
    const strangerAssign = await h.asUser(strangerId).from("assignments").select("*").eq("group_id", groupId);
    expect(strangerAssign.data).toHaveLength(0);
    const aliceProg = await h.asUser(aliceId).rpc("group_progress", { p_group_id: groupId });
    expect(aliceProg.error).not.toBeNull();
    const aliceExcl = await h.asUser(aliceId).from("exclusions").select("*").eq("group_id", groupId);
    expect(aliceExcl.data).toHaveLength(0);

    // Organizer sees ONLY their own giver_id assignment (1 of 4), NEVER anyone else's
    const orgAssign = await h.asUser(orgId).from("assignments").select("*").eq("group_id", groupId);
    expect(orgAssign.data).toHaveLength(1);
    expect(orgAssign.data?.[0]?.giver_id).toBe(orgId);

    // Organizer cannot overwrite gift_date or draw_at directly
    const badUpdate = await h.asUser(orgId).from("groups").update({ gift_date: "2026-12-06" }).eq("id", groupId);
    expect(badUpdate.error).not.toBeNull();

    // Early reveal before gift_date requires explicit early = true
    await expect(revealGroup(h.service, groupId, orgId, false)).rejects.toMatchObject({ status: 409 });
    const revealed = await revealGroup(h.service, groupId, orgId, true);
    expect(revealed.early_reveal).toBe(true);
    expect(h.tables.groups[0]?.gift_date).toBe("2099-12-31");
    expect(h.tables.groups[0]?.early_reveal).toBe(true);

    // After reveal, FairInfo unlocks seed
    const postFair = await getFairInfo(h.service, groupId, bobId);
    expect(postFair.seed).toBe(seed);
  });

  it("rejects IMPOSSIBLE exclusion configurations cleanly in performDraw", async () => {
    const h = createRlsTestHarness();
    const u1 = "u-1";
    const u2 = "u-2";
    const gid = "g-imp";
    h.tables.groups.push({
      id: gid,
      name: "Impossible",
      budget_kzt: 5000,
      gift_date: "2099-12-31",
      organizer_id: u1,
      status: "gathering",
      fair_commit: "abc",
    });
    h.tables.group_fairness.push({ group_id: gid, fair_seed: "seed123", fair_commit: "abc" });
    h.tables.group_members.push(
      { group_id: gid, user_id: u1, joined_at: "2026-12-01T00:00:00Z" },
      { group_id: gid, user_id: u2, joined_at: "2026-12-01T00:01:00Z" },
    );
    h.tables.exclusions.push({ id: "ex-imp", group_id: gid, user_a: u1, user_b: u2 });

    await expect(performDraw(h.service, gid, u1)).rejects.toMatchObject({ status: 409 });
    expect(h.tables.assignments).toHaveLength(0);
  });

  it("assigns collision-free sequential fallback names within a group", () => {
    const map = buildGroupNameMap(
      [
        { user_id: "b", display_name: ".", joined_at: "2026-12-01T00:02:00Z" },
        { user_id: "a", display_name: "Участник 1", joined_at: "2026-12-01T00:01:00Z" },
        { user_id: "c", display_name: "---", joined_at: "2026-12-01T00:03:00Z" },
      ],
      "ru",
    );
    expect(map.get("a")).toBe("Участник 1");
    expect(map.get("b")).toBe("Участник 2");
    expect(map.get("c")).toBe("Участник 3");
    expect(new Set(map.values()).size).toBe(3);
  });

  it("rejects spoofed image magic bytes on gift photo upload", async () => {
    const fakePayload = Buffer.from("<svg onload=alert(1)>").toString("base64");
    const h = createRlsTestHarness();
    await expect(
      uploadGiftPhoto(h.service, "u-1", "a-1", `data:image/jpeg;base64,${fakePayload}`),
    ).rejects.toMatchObject({ status: 400 });
  });

  it("hides recipient phone in anonymous delivery and allows giver shipment tracking", async () => {
    const h = createRlsTestHarness();
    const gid = "g-deliv";
    const giver = "u-giver";
    const recip = "u-recip";
    const stranger = "u-stranger";
    h.tables.profiles.push(
      { id: giver, display_name: "Giver", locale: "ru" },
      { id: recip, display_name: "Recip", locale: "ru" },
      { id: stranger, display_name: "Stranger", locale: "ru" },
    );
    h.tables.groups.push({ id: gid, name: "Delivery Test", budget_kzt: 10000, gift_date: "2026-12-31", organizer_id: giver, status: "drawn" });
    h.tables.group_members.push(
      { group_id: gid, user_id: giver, is_organizer: true, joined_at: "2026-12-01T00:00:00Z" },
      { group_id: gid, user_id: recip, is_organizer: false, joined_at: "2026-12-01T00:01:00Z" },
    );
    h.tables.assignments.push({
      id: "as-deliv",
      group_id: gid,
      giver_id: giver,
      recipient_id: recip,
      bought_at: null,
      received_at: null,
      tracking_code: null,
      shipped_at: null,
    });

    await saveMyDelivery(h.service, gid, recip, {
      city: "Алматы",
      pickupPoint: "Kaspi Postomat — Достык 10",
      courierNote: "После 18:00",
      contactPhone: "+77001234567",
      hidePhone: true,
      lat: 43.24,
      lon: 76.95,
      dgisId: "7000001",
    });

    // RLS: giver cannot directly select group_delivery_preferences of recipient
    const directRead = await h.asUser(giver).from("group_delivery_preferences").select("*").eq("group_id", gid);
    expect(directRead.data).toHaveLength(0);

    // Giver reads via service view: sees PVZ/city/coords, phone masked as null
    const forGiver = await getRecipientDelivery(h.service, gid, giver);
    expect(forGiver?.city).toBe("Алматы");
    expect(forGiver?.pickupPoint).toBe("Kaspi Postomat — Достык 10");
    expect(forGiver?.hidePhone).toBe(true);
    expect(forGiver?.contactPhone).toBeNull();

    // Non-giver cannot mark gift shipped
    await expect(markGiftShipped(h.service, gid, stranger, "as-deliv", "KZ999")).rejects.toMatchObject({ status: 403 });

    // Giver marks shipped; recipient receives tracking code without exposing giver
    await markGiftShipped(h.service, gid, giver, "as-deliv", "KZ123456");
    const forRecip = await getMyDelivery(h.service, gid, recip);
    expect(forRecip.trackingCode).toBe("KZ123456");
    expect(forRecip.shippedAt).toBeTruthy();
  });

  it("manages group pools with pledge/paid accounting and creator/organizer permissions", async () => {
    const h = createRlsTestHarness();
    const gid = "g-pool";
    const org = "u-org";
    const mem = "u-mem";
    const outsider = "u-out";
    h.tables.profiles.push(
      { id: org, display_name: "Организатор", locale: "ru" },
      { id: mem, display_name: "Алия", locale: "ru" },
      { id: outsider, display_name: "Чужой", locale: "ru" },
    );
    h.tables.groups.push({ id: gid, name: "Pool Test", budget_kzt: 10000, gift_date: "2026-12-31", organizer_id: org, status: "drawn" });
    h.tables.group_members.push(
      { group_id: gid, user_id: org, is_organizer: true, joined_at: "2026-12-01T00:00:00Z" },
      { group_id: gid, user_id: mem, is_organizer: false, joined_at: "2026-12-01T00:01:00Z" },
    );

    const created = await createGroupPool(h.service, gid, mem, {
      title: "Кофеварка в офис",
      targetAmountKzt: 20000,
      note: "Перевод по номеру",
    });
    expect(created).toHaveLength(1);
    const poolId = created[0].id;

    await pledgeGroupPool(h.service, gid, mem, poolId, 5000);
    const afterOrg = await pledgeGroupPool(h.service, gid, org, poolId, 15000);
    expect(afterOrg[0].pledgedKzt).toBe(20000);
    expect(afterOrg[0].paidKzt).toBe(0);

    const afterPaid = await setPoolContributionStatus(h.service, gid, mem, poolId, org, "paid");
    expect(afterPaid[0].paidKzt).toBe(15000);

    // Outsider cannot read pools via RLS or pledge
    const directPools = await h.asUser(outsider).from("group_pools").select("*").eq("group_id", gid);
    expect(directPools.data).toHaveLength(0);
    await expect(pledgeGroupPool(h.service, gid, outsider, poolId, 1000)).rejects.toMatchObject({ status: 403 });

    // Non-creator / non-organizer cannot delete pool, but organizer can close & delete
    const member2 = "u-mem2";
    h.tables.profiles.push({ id: member2, display_name: "Тимур", locale: "ru" });
    h.tables.group_members.push({ group_id: gid, user_id: member2, is_organizer: false, joined_at: "2026-12-01T00:02:00Z" });
    await expect(deleteGroupPool(h.service, gid, member2, poolId)).rejects.toMatchObject({ status: 403 });

    const closed = await toggleGroupPoolClosed(h.service, gid, org, poolId, true);
    expect(closed[0].isClosed).toBe(true);
    await expect(pledgeGroupPool(h.service, gid, member2, poolId, 2000)).rejects.toMatchObject({ status: 409 });

    const afterDelete = await deleteGroupPool(h.service, gid, mem, poolId);
    expect(afterDelete).toHaveLength(0);
  });

  it("creates group with manual draw (null drawAt) and rejects invalid dates", async () => {
    const h = createRlsTestHarness();
    const org = "u-neworg";
    h.tables.profiles.push({ id: org, display_name: "Org", locale: "ru" });

    const created = await createGroupServer(h.service, org, {
      name: "Тест 2",
      budgetKzt: 10000,
      drawAt: null,
      giftDate: "2026-12-31",
      wishlistDeadline: "",
    });
    expect(created.ok).toBe(true);
    expect(h.tables.groups).toHaveLength(1);
    expect(h.tables.groups[0].draw_at).toBeNull();
    expect(h.tables.groups[0].wishlist_deadline).toBeNull();

    await expect(
      createGroupServer(h.service, org, {
        name: "Bad Dates",
        budgetKzt: 10000,
        drawAt: "2027-01-05T09:00:00+05:00",
        giftDate: "2026-12-31",
      }),
    ).rejects.toMatchObject({ status: 400 });
  });
});

const hasLiveSupabase = Boolean(
  process.env.SUPABASE_URL && process.env.SUPABASE_ANON_KEY && process.env.SUPABASE_SERVICE_ROLE_KEY,
);

describe.runIf(hasLiveSupabase)("live Supabase RLS & apply_draw integration", () => {
  it("enforces RLS and apply_draw against live Postgres", async () => {
    const url = process.env.SUPABASE_URL!;
    const anonKey = process.env.SUPABASE_ANON_KEY!;
    const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY!;
    const adminClient = createClient(url, serviceKey, { auth: { persistSession: false } });

    const ts = Date.now();
    const emails = [1, 2, 3, 4].map((n) => `rls-test-${ts}-${n}@example.invalid`);
    const createdUsers: string[] = [];
    let groupId: string | null = null;

    try {
      for (const email of emails) {
        const { data } = await adminClient.auth.admin.createUser({
          email,
          password: "TestPassword123!",
          email_confirm: true,
        });
        if (data.user) createdUsers.push(data.user.id);
      }
      expect(createdUsers).toHaveLength(4);
      const [orgId, u2, u3, strangerId] = createdUsers;

      const { data: group } = await adminClient
        .from("groups")
        .insert({
          name: `RLS Check ${ts}`,
          budget_kzt: 5000,
          gift_date: "2099-12-31",
          organizer_id: orgId,
        })
        .select("id")
        .single();
      groupId = group?.id as string;

      await adminClient.from("group_members").insert([
        { group_id: groupId, user_id: u2 },
        { group_id: groupId, user_id: u3 },
      ]);
      await adminClient.from("exclusions").insert({ group_id: groupId, user_a: orgId, user_b: u2 });

      const { error: badDraw } = await adminClient.rpc("apply_draw", {
        p_group_id: groupId,
        p_pairs: [
          { giver: orgId, recipient: u2 },
          { giver: u2, recipient: u3 },
          { giver: u3, recipient: orgId },
        ],
      });
      expect(badDraw?.message).toContain("exclusion_hit");

      const { error: okDraw } = await adminClient.rpc("apply_draw", {
        p_group_id: groupId,
        p_pairs: [
          { giver: orgId, recipient: u3 },
          { giver: u3, recipient: u2 },
          { giver: u2, recipient: orgId },
        ],
      });
      expect(okDraw).toBeNull();

      const strangerClient = createClient(url, anonKey, { auth: { persistSession: false } });
      await strangerClient.auth.signInWithPassword({ email: emails[3], password: "TestPassword123!" });
      const { data: strangerRows } = await strangerClient.from("assignments").select("*").eq("group_id", groupId);
      expect(strangerRows ?? []).toHaveLength(0);

      const orgClient = createClient(url, anonKey, { auth: { persistSession: false } });
      await orgClient.auth.signInWithPassword({ email: emails[0], password: "TestPassword123!" });
      const { data: orgRows } = await orgClient.from("assignments").select("*").eq("group_id", groupId);
      expect(orgRows ?? []).toHaveLength(1);
      expect(orgRows?.[0]?.giver_id).toBe(orgId);
      expect(strangerId).toBeTruthy();
    } finally {
      if (groupId) await adminClient.from("groups").delete().eq("id", groupId);
      for (const uid of createdUsers) {
        await adminClient.auth.admin.deleteUser(uid).catch(() => undefined);
      }
    }
  });
});
