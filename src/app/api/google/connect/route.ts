import { guard } from "@/lib/auth/access";
import { randomBytes } from "node:crypto";
import { DRIVE_SCOPE, SHEETS_SCOPE, oauthClient, oauthConfigured } from "@/lib/google/oauth";

/** GET: sends the person to Google's consent screen to let Ad Studio read Drive pictures as them. */
export async function GET(req: Request) {
  const origin = new URL(req.url).origin;
  try { await guard("admin", "Started Google Drive connect"); } catch { return Response.redirect(`${origin}/settings?google=admin-only`, 303); }
  if (!oauthConfigured()) return Response.redirect(`${origin}/settings?google=not-configured`, 303);
  const nonce = randomBytes(16).toString("base64url");
  const url = oauthClient(`${origin}/api/google/callback`).generateAuthUrl({ access_type: "offline", prompt: "consent", scope: ["openid", "email", DRIVE_SCOPE, SHEETS_SCOPE], state: nonce, hd: "surveymonkey.com" });
  const secure = origin.startsWith("https:");
  return new Response(null, { status: 303, headers: { Location: url, "Set-Cookie": `google_oauth_nonce=${nonce}; Path=/api/google; Max-Age=600; HttpOnly; SameSite=Lax${secure ? "; Secure" : ""}` } });
}
