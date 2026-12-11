import "server-only";
import { waitUntil } from "@vercel/functions";
import { PGlite } from "@electric-sql/pglite";
import { Redis } from "@upstash/redis";

/**
 * Persistence for the in-process Postgres (PGlite) on Upstash Redis.
 *
 * Every query keeps running against a real Postgres engine in memory, so no query code changes. After a write the
 * whole database is dumped, gzipped, split into chunks and saved to Redis; a new instance loads the latest snapshot
 * when it starts, and a running instance checks the snapshot version every few seconds and reloads when another
 * instance has saved a newer one. Last saved write wins, which is fine for a small internal team.
 */

export interface Kv {
  get(key: string): Promise<string | null>;
  set(key: string, value: string): Promise<void>;
  del(...keys: string[]): Promise<void>;
}

const url = process.env.KV_REST_API_URL ?? process.env.UPSTASH_REDIS_REST_URL;
const token = process.env.KV_REST_API_TOKEN ?? process.env.UPSTASH_REDIS_REST_TOKEN;

/** Redis is the store when the integration's variables are present, unless DB_BACKEND=postgres says otherwise. */
export const kvConfigured = () => !!(url && token) && process.env.DB_BACKEND !== "postgres";

let redis: Redis | undefined;
export function upstashKv(): Kv {
  redis ??= new Redis({ url: url!, token: token!, automaticDeserialization: false });
  const r = redis;
  return {
    get: async (k) => (await r.get<string>(k)) ?? null,
    set: async (k, v) => { await r.set(k, v); },
    del: async (...k) => { if (k.length) await r.del(...k); },
  };
}

export function memoryKv(): Kv & { size(): number } {
  const m = new Map<string, string>();
  return {
    get: async (k) => m.get(k) ?? null,
    set: async (k, v) => { m.set(k, v); },
    del: async (...k) => { for (const x of k) m.delete(x); },
    size: () => m.size,
  };
}

interface Head { v: number; n: number }
const CHUNK = 600_000; // characters of base64 per key: well under Upstash's request size limit
const MIN_SAVE_GAP_MS = 10_000;
const CHECK_GAP_MS = 3_000;

const ns = () => `adstudio/${process.env.VERCEL_ENV ?? "local"}`;
const headKey = () => `${ns()}/head`;
const chunkKey = (v: number, i: number) => `${ns()}/snap/${v}/${i}`;

async function readSnapshot(kv: Kv): Promise<{ head: Head; blob: Blob } | null> {
  for (let attempt = 0; attempt < 3; attempt++) {
    const raw = await kv.get(headKey());
    if (!raw) return null;
    const head = JSON.parse(raw) as Head;
    const parts = await Promise.all(Array.from({ length: head.n }, (_, i) => kv.get(chunkKey(head.v, i))));
    if (parts.every((p) => p !== null)) {
      return { head, blob: new Blob([Buffer.from(parts.join(""), "base64")]) };
    }
    // A newer save deleted these chunks while we read: start over from the new head.
  }
  throw new Error("Couldn't read the saved database from Redis (it kept changing). Try again.");
}

export interface StorageStatus {
  /** "redis" while saving normally; "temporary" when saved data couldn't be read, so this is an empty stand-in that is never saved. */
  mode: "redis" | "temporary";
  /** Set when the last save failed: changes since the last good save are only in memory. */
  saveError?: string;
  loadError?: string;
  lastSavedAt?: number;
  bytes?: number;
}

export class KvPglite {
  pg!: PGlite;
  version = 0;
  /** True for the temporary stand-in: it never writes to Redis, so it can't overwrite saved data. */
  readonly = false;
  openedAt = Date.now();
  loadError?: string;
  saveError?: string;
  lastSavedAt?: number;
  bytes?: number;
  private backoff = 0;
  private dirty = false;
  private saving: Promise<void> | null = null;
  private timer: ReturnType<typeof setTimeout> | null = null;
  private timerDone: (() => void) | null = null;
  private lastSave = 0;
  private lastCheck = Date.now();

  constructor(private kv: Kv) {}

  /** Opens the newest snapshot, or an empty database when nothing has been saved yet. */
  async open(): Promise<{ fresh: boolean }> {
    const snap = await readSnapshot(this.kv);
    this.pg = snap ? await PGlite.create({ loadDataDir: snap.blob }) : await PGlite.create();
    this.version = snap?.head.v ?? 0;
    this.prevN = snap?.head.n ?? 0;
    this.watchWrites();
    return { fresh: !snap };
  }

  /** An empty database used when the saved one can't be read. It is never saved, so the real data is left alone. */
  async openFallback(reason: unknown): Promise<void> {
    this.pg = await PGlite.create();
    this.readonly = true;
    this.loadError = String((reason as Error)?.message ?? reason).slice(0, 300);
    this.openedAt = Date.now();
  }

  status(): StorageStatus {
    return { mode: this.readonly ? "temporary" : "redis", saveError: this.saveError, loadError: this.loadError, lastSavedAt: this.lastSavedAt, bytes: this.bytes };
  }

  /** Marks the database changed whenever a statement writes, so it is saved soon after. */
  private watchWrites() {
    const pg = this.pg as unknown as Record<string, (...a: unknown[]) => unknown>;
    const isWrite = (sql: unknown) =>
      typeof sql === "string" &&
      (/^\s*(insert|update|delete|truncate|create|alter|drop|merge|copy)\b/i.test(sql) ||
        (/^\s*with\b/i.test(sql) && /\b(insert\s+into|update\s+\S+\s+set|delete\s+from)\b/i.test(sql)));
    for (const name of ["query", "exec"] as const) {
      const orig = pg[name].bind(this.pg);
      pg[name] = (...args: unknown[]) => {
        const out = orig(...args);
        if (isWrite(args[0])) this.touch();
        return out;
      };
    }
    // Any transaction is assumed to have written.
    const tx = pg.transaction.bind(this.pg);
    pg.transaction = async (...args: unknown[]) => {
      const out = await tx(...args);
      this.touch();
      return out;
    };
  }

  /** Call after a write. Saves at most once every few seconds and keeps the request alive until it is saved. */
  touch(retry = false) {
    if (this.readonly) return;
    this.dirty = true;
    if (this.timer || this.saving) return;
    const wait = Math.max(this.backoff, MIN_SAVE_GAP_MS - (Date.now() - this.lastSave), 0);
    const done = new Promise<void>((resolve) => {
      this.timerDone = resolve;
      this.timer = setTimeout(async () => {
        this.timer = null;
        this.timerDone = null;
        try { await this.save(); } catch (e) {
          // A failed save (a Redis limit, a network blip) must never take the site down: keep serving from memory,
          // keep the changes marked unsaved, and try again later with a growing pause.
          console.error("Saving the database to Redis failed:", e);
          this.dirty = true;
          this.backoff = Math.min(5 * 60_000, (this.backoff || 15_000) * 2);
          this.touch(true);
        }
        resolve();
      }, wait);
    });
    // A retry runs on the warm instance's own timer: holding a request open for minutes would just waste it.
    if (!retry) { try { waitUntil(done); } catch { /* not on Vercel: the timer still runs */ } }
  }

  /** Saves any unsaved changes now and waits for it. Use after a write the very next request must be able to see. */
  async flush(): Promise<void> {
    if (this.readonly) return;
    if (this.timer) { clearTimeout(this.timer); this.timer = null; this.timerDone?.(); this.timerDone = null; }
    if (this.dirty || this.saving) await this.save();
  }

  /** Writes the current database to Redis now. */
  async save(): Promise<void> {
    if (this.readonly) return;
    if (this.saving) { await this.saving; if (!this.dirty) return; }
    this.saving = (async () => {
      this.dirty = false;
      const blob = await this.pg.dumpDataDir("gzip");
      const b64 = Buffer.from(await blob.arrayBuffer()).toString("base64");
      const n = Math.max(1, Math.ceil(b64.length / CHUNK));
      const v = Math.max(Date.now(), this.version + 1);
      await Promise.all(Array.from({ length: n }, (_, i) => this.kv.set(chunkKey(v, i), b64.slice(i * CHUNK, (i + 1) * CHUNK))));
      const old = this.version;
      await this.kv.set(headKey(), JSON.stringify({ v, n } satisfies Head));
      this.version = v;
      this.lastSave = Date.now();
      this.lastSavedAt = this.lastSave;
      this.bytes = Math.round(b64.length * 0.75);
      this.saveError = undefined;
      this.backoff = 0;
      if (old) {
        // Remove the previous snapshot's chunks. Its size is unknown here, so read its head count from the key range.
        await this.kv.del(...Array.from({ length: this.prevN }, (_, i) => chunkKey(old, i))).catch(() => {});
      }
      this.prevN = n;
    })().catch((e) => { this.saveError = String(e?.message ?? e).slice(0, 300); this.dirty = true; throw e; }).finally(() => { this.saving = null; });
    await this.saving;
  }
  private prevN = 0;

  /** True when another instance has saved a newer snapshot than the one loaded here. Checks Redis at most every few seconds. */
  async hasNewer(): Promise<boolean> {
    if (this.dirty || this.saving || this.timer) return false;
    if (Date.now() - this.lastCheck < CHECK_GAP_MS) return false;
    this.lastCheck = Date.now();
    const raw = await this.kv.get(headKey());
    if (!raw) return false;
    return (JSON.parse(raw) as Head).v > this.version;
  }
}
