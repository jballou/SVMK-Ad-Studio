import { createHash, createHmac, timingSafeEqual } from "node:crypto";

// A signed session: `v1.<payload>.<signature>`. The signature is an HMAC over the payload, so a cookie typed by hand
// or edited in the browser fails the check. No new setting is needed: the key comes from SESSION_SECRET when set, and
// otherwise from the Google client secret. Without either (local development) a fixed key is used.
export const SESSION_COOKIE = "adstudio_session";
const WEEK = 60 * 60 * 24 * 7;
export const SESSION_SECONDS = WEEK * 4;

export interface Claims { name: string; email: string; exp: number }

function key(): string | null {
  const s = process.env.SESSION_SECRET || process.env.GOOGLE_CLIENT_SECRET;
  if (s) return createHash("sha256").update(`adstudio-session:${s}`).digest("hex");
  return process.env.NODE_ENV === "production" ? null : "development-only-key";
}

const sign = (k: string, body: string) => createHmac("sha256", k).update(body).digest("base64url");

export function signSession(user: { name: string; email: string }, now = Date.now()): string {
  const k = key();
  if (!k) throw new Error("Sign-in isn't configured.");
  const body = Buffer.from(JSON.stringify({ name: user.name, email: user.email, exp: Math.floor(now / 1000) + SESSION_SECONDS } satisfies Claims)).toString("base64url");
  return `v1.${body}.${sign(k, `v1.${body}`)}`;
}

export function verifySession(raw: string | undefined | null, now = Date.now()): Claims | null {
  const k = key();
  if (!raw || !k) return null;
  const [v, body, sig, extra] = raw.split(".");
  if (v !== "v1" || !body || !sig || extra !== undefined) return null;
  const want = Buffer.from(sign(k, `v1.${body}`)), got = Buffer.from(sig);
  if (want.length !== got.length || !timingSafeEqual(want, got)) return null;
  try {
    const c = JSON.parse(Buffer.from(body, "base64url").toString("utf8")) as Partial<Claims>;
    if (typeof c.name !== "string" || typeof c.email !== "string" || typeof c.exp !== "number" || c.exp * 1000 < now) return null;
    return { name: c.name, email: c.email, exp: c.exp };
  } catch { return null; }
}
