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
