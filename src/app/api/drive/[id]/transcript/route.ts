import { eq } from "drizzle-orm";
import { getDb } from "@/db";
import * as t from "@/db/schema";
import { currentUser } from "@/lib/auth/access";
import { getTranscript, transcriptionConfigured } from "@/lib/ads/transcript";

const ID = /^[\w-]{10,100}$/;

/** GET: the words spoken in an ad's audio, with timings. `{ captions: null }` when transcription isn't set up. */
export async function GET(_req: Request, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  if (!ID.test(id) || !(await currentUser())) return new Response("Not found", { status: 404 });
  const known = await (await getDb()).select({ id: t.ads.id }).from(t.ads).where(eq(t.ads.driveFileId, id)).limit(1);
  if (!known.length) return new Response("Not found", { status: 404 });
  try {
    const r = await getTranscript(id);
    return Response.json({ configured: transcriptionConfigured() || !!r, captions: r?.captions ?? null }, { headers: { "Cache-Control": "private, max-age=3600" } });
  } catch (e) {
    console.error("transcript failed", id, e);
    return Response.json({ configured: true, captions: null, error: "Couldn't transcribe this audio." }, { status: 502 });
  }
}
