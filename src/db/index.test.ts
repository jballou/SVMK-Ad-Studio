import { count } from "drizzle-orm";
import { describe, expect, it, vi } from "vitest";
import { memoryKv } from "./kv-store";
import { users, ads, templates } from "./schema";

vi.mock("server-only", () => ({}));

describe("Redis-backed getDb", () => {
  it("starts empty with starter templates, saves, and a second start finds the same data", async () => {
    const { openKvDb } = await import("./index");
    const kv = memoryKv();
    const db = await openKvDb(kv);
    expect((await db.select({ n: count() }).from(ads))[0].n).toBe(0);
    expect((await db.select({ n: count() }).from(templates))[0].n).toBeGreaterThan(0);
    await db.insert(users).values({ email: "someone@example.com", name: "Someone", role: "admin" });
    const g = globalThis as unknown as { __adStudioKv: { save(): Promise<void>; pg: { close(): Promise<void> } } };
    await g.__adStudioKv.save();
    await g.__adStudioKv.pg.close();

    const again = await openKvDb(kv);
    const rows = await again.select().from(users);
    expect(rows.map((r) => r.email)).toContain("someone@example.com");
    await g.__adStudioKv.pg.close();
  }, 120_000);
});

describe("when Redis fails", () => {
  const failing = (): import("./kv-store").Kv & { writes: number } => {
    const k = { writes: 0, get: async () => { throw new Error("ERR max daily request limit exceeded"); }, set: async () => { k.writes++; }, del: async () => { k.writes++; } };
    return k;
  };

  it("stays up on an empty stand-in and never writes to Redis", async () => {
    const { openKvDb, storageStatus } = await import("./index");
    const kv = failing();
    const db = await openKvDb(kv);
    expect((await db.select({ n: count() }).from(ads))[0].n).toBe(0);
    await db.insert(users).values({ email: "temp@example.com", name: "Temp", role: "viewer" });
    const g = globalThis as unknown as { __adStudioKv: { touch(): void; save(): Promise<void>; pg: { close(): Promise<void> } } };
    g.__adStudioKv.touch();
    await g.__adStudioKv.save();
    expect(kv.writes).toBe(0);
    expect(storageStatus()).toMatchObject({ mode: "temporary" });
    expect(storageStatus()?.loadError).toContain("limit");
    await g.__adStudioKv.pg.close();
  }, 120_000);

  it("keeps serving and keeps changes marked unsaved when a save fails, then recovers", async () => {
    const { KvPglite, memoryKv } = await import("./kv-store");
    const mem = memoryKv();
    let down = true;
    const kv = { get: mem.get, del: mem.del, set: async (k: string, v: string) => { if (down) throw new Error("quota"); return mem.set(k, v); } };
    const s = new KvPglite(kv);
    await s.open();
    await s.pg.exec("create table t(a int)");
    await expect(s.save()).rejects.toThrow("quota");
    expect(s.status().saveError).toContain("quota");
    expect((await s.pg.query<{ n: number }>("select count(*)::int n from t")).rows[0].n).toBe(0); // still serving
    down = false;
    await s.save();
    expect(s.status().saveError).toBeUndefined();
    expect(s.status().lastSavedAt).toBeGreaterThan(0);
    await s.pg.close();
  }, 120_000);
});

describe("flushDb", () => {
  it("saves pending changes before returning, so the next request on another server sees them", async () => {
    const { openKvDb, flushDb } = await import("./index");
    const { KvPglite } = await import("./kv-store");
    const kv = memoryKv();
    const db = await openKvDb(kv);
    await db.insert(users).values({ email: "flush@example.com", name: "Flush", role: "viewer" });
    await flushDb();
    const other = new KvPglite(kv);
    await other.open();
    const r = await other.pg.query<{ email: string }>("select email from users where email = 'flush@example.com'");
    expect(r.rows).toHaveLength(1);
    await other.pg.close();
    const g = globalThis as unknown as { __adStudioKv: { pg: { close(): Promise<void> } } };
    await g.__adStudioKv.pg.close();
  }, 120_000);
});
