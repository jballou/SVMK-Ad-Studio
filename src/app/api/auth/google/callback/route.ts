import { oauthClient } from "@/lib/google/oauth";
import { ALLOWED_DOMAIN, USER_COOKIE, safeNext } from "@/lib/auth/session";
import { SESSION_COOKIE, SESSION_SECONDS, signSession } from "@/lib/auth/token";
import { recordSignIn } from "@/lib/auth/access";

const cookie = (req: Request, name: string) => new RegExp(`(?:^|;\\s*)${name}=([^;]+)`).exec(req.headers.get("cookie") ?? "")?.[1];

/** GET: Google sends the person back here. Check it's a verified surveymonkey.com account, then sign them in. */
export async function GET(req: Request) {
  const url = new URL(req.url);
  const secure = url.origin.startsWith("https:");
  const flags = `Path=/; SameSite=Lax${secure ? "; Secure" : ""}`;
  const clear = (n: string) => `${n}=; Path=/api/auth; Max-Age=0`;
  const fail = (e: string) => {
    const h = new Headers({ Location: `${url.origin}/login?error=${e}` });
    h.append("Set-Cookie", clear("signin_nonce")); h.append("Set-Cookie", clear("signin_next"));
    return new Response(null, { status: 303, headers: h });
  };
  const nonce = cookie(req, "signin_nonce"), code = url.searchParams.get("code");
  if (url.searchParams.get("error")) return fail("denied");
  if (!code || !nonce || nonce !== url.searchParams.get("state")) return fail("failed");
  try {
    const client = oauthClient(`${url.origin}/api/auth/google/callback`);
    const { tokens } = await client.getToken(code);
    if (!tokens.id_token) return fail("failed");
    const p = (await client.verifyIdToken({ idToken: tokens.id_token, audience: process.env.GOOGLE_CLIENT_ID })).getPayload();
    const email = (p?.email ?? "").toLowerCase();
    if (!p || !p.email_verified || p.hd !== ALLOWED_DOMAIN || !email.endsWith(`@${ALLOWED_DOMAIN}`)) return fail("wrong-account");
    const name = (p.name ?? email.split("@")[0]).trim().replace(/\s+/g, " ").slice(0, 60);
    const me = await recordSignIn(name, email);
    const next = safeNext(decodeURIComponent(cookie(req, "signin_next") ?? "%2F"));
    const h = new Headers({ Location: `${url.origin}${next}` });
    h.append("Set-Cookie", `${SESSION_COOKIE}=${signSession({ name: me.name, email })}; ${flags}; Max-Age=${SESSION_SECONDS}; HttpOnly`);
    // A readable hint so the sidebar can show the name before /api/me answers. Not trusted by the server.
    h.append("Set-Cookie", `${USER_COOKIE}=${encodeURIComponent(JSON.stringify({ name: me.name, email, role: me.role }))}; ${flags}; Max-Age=${SESSION_SECONDS}`);
    h.append("Set-Cookie", clear("signin_nonce")); h.append("Set-Cookie", clear("signin_next"));
    return new Response(null, { status: 303, headers: h });
  } catch {
    return fail("failed");
  }
}
