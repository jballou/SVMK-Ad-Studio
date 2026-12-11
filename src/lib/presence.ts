import "server-only";
import { Redis } from "@upstash/redis";

/** Who is in the app right now. Kept out of the database so a heartbeat never costs a database write. */
export const ONLINE_MS = 240_000; // the client checks in every 2 minutes

interface Person { email: string; name: string }

const url = process.env.KV_REST_API_URL ?? process.env.UPSTASH_REDIS_REST_URL;
const token = process.env.KV_REST_API_TOKEN ?? process.env.UPSTASH_REDIS_REST_TOKEN;
const KEY = `adstudio/${process.env.VERCEL_ENV ?? "local"}/presence`;

const g = globalThis as unknown as { __presence?: Map<string, { name: string; at: number }>; __presenceRedis?: Redis };

/** Records that `me` is here and returns everyone seen within ONLINE_MS, sorted by name. */
export async function beat(me: Person): Promise<Person[]> {
  const now = Date.now();
  if (url && token) {
    const r = (g.__presenceRedis ??= new Redis({ url, token, automaticDeserialization: false }));
    const member = JSON.stringify({ email: me.email, name: me.name });
    // Drop this person's older entries (their name may have changed) is skipped: members are replaced by score only.
    const p = r.pipeline();
    p.zadd(KEY, { score: now, member });
    p.zrange<string[]>(KEY, now - ONLINE_MS, "+inf", { byScore: true });
    if (Math.random() < 0.05) p.zremrangebyscore(KEY, 0, now - ONLINE_MS);
    const out = await p.exec();
    const seen = new Map<string, Person>();
    for (const raw of out[1] as string[]) {
      try { const x = JSON.parse(raw) as Person; seen.set(x.email, x); } catch { /* ignore a bad entry */ }
    }
    return [...seen.values()].sort((a, b) => a.name.localeCompare(b.name));
  }
  const m = (g.__presence ??= new Map());
  m.set(me.email, { name: me.name, at: now });
  return [...m.entries()].filter(([, v]) => now - v.at < ONLINE_MS).map(([email, v]) => ({ email, name: v.name })).sort((a, b) => a.name.localeCompare(b.name));
}
