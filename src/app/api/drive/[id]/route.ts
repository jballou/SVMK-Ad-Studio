import { eq, or, sql } from "drizzle-orm";
import { getDb } from "@/db";
import * as t from "@/db/schema";
import { driveConfigured, driveThumbnail } from "@/lib/import/drive";

const ID = /^[\w-]{10,100}$/;

/**
 * A preview of a Drive file the DAM sheet points at. Only files recorded on an ad are served, so this can't be used
 * to read anything else the service account can see. Without a service account it sends the browser to Drive's own
 * thumbnail (works for people signed in to Google with access).
 */
export async function GET(_req: Request, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  if (!ID.test(id)) return new Response("Not found", { status: 404 });
  const db = await getDb();
  const known = await db.select({ id: t.ads.id }).from(t.ads).where(or(eq(t.ads.driveFileId, id), sql`${t.ads.slides} @> ${JSON.stringify([{ fileId: id }])}::jsonb`)).limit(1);
  if (!known.length) return new Response("Not found", { status: 404 });
  if (!driveConfigured()) return Response.redirect(`https://drive.google.com/thumbnail?id=${id}&sz=w640`, 302);
  try {
    const img = await driveThumbnail(id);
    if (!img) return new Response("No preview", { status: 404 });
    return new Response(img.bytes as BodyInit, { headers: { "Content-Type": img.type, "Cache-Control": "public, max-age=86400, s-maxage=604800, stale-while-revalidate=86400", "X-Content-Type-Options": "nosniff" } });
  } catch {
    return new Response("Drive didn't respond", { status: 502 });
  }
}
