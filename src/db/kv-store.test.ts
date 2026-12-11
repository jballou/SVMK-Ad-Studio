import { describe, expect, it, vi } from "vitest";
import { KvPglite, memoryKv } from "./kv-store";

vi.mock("server-only", () => ({}));

const count = async (s: KvPglite) => (await s.pg.query<{ n: number }>("select count(*)::int n from t")).rows[0].n;

describe("Redis-backed database", () => {
  it("saves a snapshot that a new instance loads, and tells a running instance when a newer one exists", async () => {
    const kv = memoryKv();
    const a = new KvPglite(kv);
    expect((await a.open()).fresh).toBe(true);
    await a.pg.exec("create table t(a int)");
    await a.pg.query("insert into t values ($1)", [1]);
    await a.save();
    expect(kv.size()).toBeGreaterThan(1);

    const b = new KvPglite(kv);
    expect((await b.open()).fresh).toBe(false);
    expect(await count(b)).toBe(1);

    await a.pg.query("insert into t values ($1)", [2]);
    await a.save();
    (b as unknown as { lastCheck: number }).lastCheck = 0;
    expect(await b.hasNewer()).toBe(true);
    const c = new KvPglite(kv);
    await c.open();
    expect(await count(c)).toBe(2);
    // Saving again removes the previous snapshot's chunks instead of piling them up.
    const before = kv.size();
    await a.pg.query("insert into t values ($1)", [3]);
    await a.save();
    expect(kv.size()).toBeLessThanOrEqual(before);
    await Promise.all([a.pg.close(), b.pg.close(), c.pg.close()]);
  }, 120_000);

  it("notices writes on its own, and not reads", async () => {
    const kv = memoryKv();
    const a = new KvPglite(kv);
    await a.open();
    await a.pg.exec("create table t(a int)");
    await a.save();
    const dirty = () => (a as unknown as { dirty: boolean }).dirty;
    await a.pg.query("select * from t");
    expect(dirty()).toBe(false);
    await a.pg.query("insert into t values (1)");
    expect(dirty()).toBe(true);
    await a.save();
    expect(dirty()).toBe(false);
    await a.pg.transaction(async (tx) => { await tx.query("insert into t values (2)"); });
    expect(dirty()).toBe(true);
    await a.pg.close();
  }, 120_000);
});
