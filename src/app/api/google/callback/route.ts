import { DRIVE_SCOPE, SHEETS_SCOPE, getDriveConnection, oauthClient, saveDriveConnection } from "@/lib/google/oauth";

/** GET: Google sends the person back here with a one-time code. */
export async function GET(req: Request) {
  const url = new URL(req.url);
  const done = (flag: string) => new Response(null, { status: 303, headers: { Location: `${url.origin}/settings/integrations?google=${flag}`, "Set-Cookie": "google_oauth_nonce=; Path=/api/google; Max-Age=0" } });
  const nonce = /(?:^|;\s*)google_oauth_nonce=([^;]+)/.exec(req.headers.get("cookie") ?? "")?.[1];
  const code = url.searchParams.get("code");
  if (url.searchParams.get("error")) return done("denied");
  if (!code || !nonce || nonce !== url.searchParams.get("state")) return done("failed");
  try {
    const client = oauthClient(`${url.origin}/api/google/callback`);
    const { tokens } = await client.getToken(code);
    const granted = (tokens.scope ?? "").split(" ");
    if (![DRIVE_SCOPE, SHEETS_SCOPE].every((x) => granted.includes(x))) return done("partial");
    const info = tokens.id_token ? await client.verifyIdToken({ idToken: tokens.id_token, audience: process.env.GOOGLE_CLIENT_ID }) : null;
    const email = info?.getPayload()?.email ?? "";
    if (!email.endsWith("@surveymonkey.com")) return done("wrong-account");
    const refreshToken = tokens.refresh_token ?? (await getDriveConnection())?.refreshToken;
    if (!refreshToken) return done("failed");
    await saveDriveConnection({ refreshToken, email });
    return done("connected");
  } catch {
    return done("failed");
  }
}
