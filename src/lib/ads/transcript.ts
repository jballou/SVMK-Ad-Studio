import "server-only";
import { and, eq, isNotNull, like, or, sql } from "drizzle-orm";
import { getDb } from "@/db";
import * as t from "@/db/schema";
import { generateText, Output } from "ai";
import { createGoogleGenerativeAI } from "@ai-sdk/google";
import { z } from "zod";
import { downloadDriveAudio } from "@/lib/import/drive";
import { toCaptions, type Caption } from "./captions";

export const transcriptionConfigured = () => !!process.env.GOOGLE_GENERATIVE_AI_API_KEY;
const key = (id: string) => `transcript:${id}`;

/** An ad's spoken words with timings. Made once, on first play, and kept so nobody pays for the same file twice. */
export async function getTranscript(driveId: string): Promise<{ captions: Caption[] } | null> {
  const db = await getDb();
  const [row] = await db.select().from(t.appSettings).where(eq(t.appSettings.key, key(driveId)));
  const kept = row?.value as { captions?: Caption[] } | undefined;
  if (kept?.captions) return { captions: kept.captions };
  if (!transcriptionConfigured()) return null;

  const file = await downloadDriveAudio(driveId);
  if (!file) {
    // Too large to send inline: keep an empty transcript so it isn't tried again on every pass.
    await db.insert(t.appSettings).values({ key: key(driveId), value: { captions: [], skipped: "too large" } }).onConflictDoUpdate({ target: t.appSettings.key, set: { value: { captions: [], skipped: "too large" }, updatedAt: new Date() } });
    return null;
  }
  const { bytes, mimeType } = file;
  const google = createGoogleGenerativeAI({ apiKey: process.env.GOOGLE_GENERATIVE_AI_API_KEY });
  const { output } = await generateText({
    model: google(process.env.GEMINI_MODEL?.trim() || "gemini-flash-latest"),
    messages: [{ role: "user", content: [
      { type: "text", text: "Transcribe the speech in this audio or video. Return phrases of a sentence or less, each with its start and end time in seconds from the beginning. Skip music and silence. If there is no speech, return an empty list." },
      { type: "file", data: bytes, mediaType: mimeType },
    ] }],
    output: Output.array({ element: z.object({ start: z.number(), end: z.number(), text: z.string() }) }),
    maxRetries: 4,
    abortSignal: AbortSignal.timeout(90_000),
  });
  const segments: unknown = output;
  const captions = toCaptions(segments);
  await db.insert(t.appSettings).values({ key: key(driveId), value: { captions } }).onConflictDoUpdate({ target: t.appSettings.key, set: { value: { captions }, updatedAt: new Date() } });
  return { captions };
}

const inFlight = new Set<string>();

/**
 * Transcribes audio ads that don't have captions yet, a few at a time, so they are ready before anyone presses play.
 * Safe to call often: it does nothing when every audio ad already has captions, and skips files already being done.
 */
export async function warmTranscripts(limit = 2): Promise<number> {
  if (!transcriptionConfigured()) return 0;
  const db = await getDb();
  const rows = await db.select({ id: t.ads.driveFileId }).from(t.ads)
    .where(and(isNotNull(t.ads.driveFileId), or(like(t.ads.fileMime, "audio/%"), like(t.ads.fileMime, "video/%")), eq(t.ads.isSample, false), sql`not exists (select 1 from ${t.appSettings} where ${t.appSettings.key} = 'transcript:' || ${t.ads.driveFileId})`))
    .groupBy(t.ads.driveFileId);
  let done = 0;
  for (const { id } of rows) {
    if (!id || inFlight.has(id)) continue;
    if (done >= limit) break;
    inFlight.add(id);
    try { if (await getTranscript(id)) done++; } catch (e) { console.error("warm transcript failed", id, e); } finally { inFlight.delete(id); }
  }
  return done;
}
