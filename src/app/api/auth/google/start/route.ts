import { randomBytes } from "node:crypto";
import { oauthClient, oauthConfigured } from "@/lib/google/oauth";
import { ALLOWED_DOMAIN, safeNext } from "@/lib/auth/session";

/** GET: sends the person to Google to prove who they are. Identity scopes only; no access to Drive, mail or anything else. */
export async function GET(req: Request) {
  const u = new URL(req.url);
  if (!oauthConfigured()) return Response.redirect(`${u.origin}/login?error=not-configured`, 303);
  const nonce = randomBytes(16).toString("base64url");
  const url = oauthClient(`${u.origin}/api/auth/google/callback`).generateAuthUrl({ scope: ["openid", "email", "profile"], state: nonce, hd: ALLOWED_DOMAIN, prompt: "select_account" });
  const secure = u.origin.startsWith("https:");
  const next = encodeURIComponent(safeNext(u.searchParams.get("next")));
  const attrs = `Path=/api/auth; Max-Age=600; HttpOnly; SameSite=Lax${secure ? "; Secure" : ""}`;
  const headers = new Headers({ Location: url });
  headers.append("Set-Cookie", `signin_nonce=${nonce}; ${attrs}`);
  headers.append("Set-Cookie", `signin_next=${next}; ${attrs}`);
  return new Response(null, { status: 303, headers });
}
