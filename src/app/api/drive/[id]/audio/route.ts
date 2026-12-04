import { eq } from "drizzle-orm";
import { getDb } from "@/db";
import * as t from "@/db/schema";
import { client } from "@/lib/import/drive";

const ID = /^[\w-]{10,100}$/;
const API = "https://www.googleapis.com/drive/v3/files";

/**
 * Streams an ad's audio file from Drive (with Range support so the browser can seek), using the connected Google account,
 * so listeners don't need Drive access. Only the Drive file recorded on an ad is served, and only when it is audio.
 */
export async function GET(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  if (!ID.test(id)) return new Response("Not found", { status: 404 });
  const db = await getDb();
  const known = await db.select({ id: t.ads.id }).from(t.ads).where(eq(t.ads.driveFileId, id)).limit(1);
  if (!known.length) return new Response("Not found", { status: 404 });
  try {
    const c = await client();
    const headers = { Authorization: `Bearer ${(await c.getAccessToken()).token}` };
    const meta = await fetch(`${API}/${encodeURIComponent(id)}?fields=mimeType&supportsAllDrives=true`, { headers });
    if (!meta.ok) return new Response("Drive didn't respond", { status: 502 });
    const { mimeType } = (await meta.json()) as { mimeType?: string };
    if (!mimeType?.startsWith("audio/")) return new Response("Not an audio file", { status: 415 });
    const range = req.headers.get("range");
    const res = await fetch(`${API}/${encodeURIComponent(id)}?alt=media&supportsAllDrives=true`, { headers: range ? { ...headers, Range: range } : headers });
    if (!res.ok && res.status !== 206) return new Response("Drive didn't respond", { status: 502 });
    const out = new Headers({ "Content-Type": mimeType, "Accept-Ranges": "bytes", "Cache-Control": "private, max-age=3600", "X-Content-Type-Options": "nosniff" });
    for (const h of ["content-length", "content-range"]) { const v = res.headers.get(h); if (v) out.set(h, v); }
    return new Response(res.body, { status: res.status, headers: out });
  } catch (e) {
    return new Response((e as { status?: number }).status === 503 ? "Connect Google Drive under Settings first." : "Drive didn't respond", { status: (e as { status?: number }).status === 503 ? 503 : 502 });
  }
}
