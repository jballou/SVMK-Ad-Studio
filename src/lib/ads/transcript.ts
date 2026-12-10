import "server-only";
import { and, eq, isNotNull, like, or, sql } from "drizzle-orm";
import { getDb } from "@/db";
import * as t from "@/db/schema";
import { downloadDriveAudio } from "@/lib/import/drive";
import type { Caption } from "./captions";

/** Speech is read on our own server with Whisper, so there is nothing to configure. */
export const transcriptionConfigured = () => true;
/** What went wrong in the latest pass, so Reload can show it. */
export const lastTranscript: { error?: string } = {};
const key = (id: string) => `transcript:${id}`;

/** An ad's spoken words with timings. Made once, on first play, and kept so nobody pays for the same file twice. */
export async function getTranscript(driveId: string): Promise<{ captions: Caption[] } | null> {
  const db = await getDb();
  const [row] = await db.select().from(t.appSettings).where(eq(t.appSettings.key, key(driveId)));
  const kept = row?.value as { captions?: Caption[]; skipped?: string } | undefined;
  // An older pass skipped files over 15 MB; those are read again now that the limit is 150 MB.
  if (kept?.captions && kept.skipped !== "too large") return { captions: kept.captions };

  const file = await downloadDriveAudio(driveId);
  if (!file) {
    // Too large to process: keep an empty transcript so it isn't tried again on every pass.
    await db.insert(t.appSettings).values({ key: key(driveId), value: { captions: [], skipped: "over 150 MB" } }).onConflictDoUpdate({ target: t.appSettings.key, set: { value: { captions: [], skipped: "over 150 MB" }, updatedAt: new Date() } });
    return null;
  }
  const { transcribeFile } = await import("./whisper");
  const captions = await transcribeFile(file.bytes);
  await db.insert(t.appSettings).values({ key: key(driveId), value: { captions } }).onConflictDoUpdate({ target: t.appSettings.key, set: { value: { captions }, updatedAt: new Date() } });
  return { captions };
}

const inFlight = new Set<string>();

/**
 * Transcribes audio ads that don't have captions yet, a few at a time, so they are ready before anyone presses play.
 * Safe to call often: it does nothing when every audio ad already has captions, and skips files already being done.
 */
export async function warmTranscripts(limit = 2): Promise<number> {
  lastTranscript.error = undefined;
  const db = await getDb();
  const rows = await db.select({ id: t.ads.driveFileId }).from(t.ads)
    .where(and(isNotNull(t.ads.driveFileId), or(like(t.ads.fileMime, "audio/%"), like(t.ads.fileMime, "video/%")), eq(t.ads.isSample, false), sql`not exists (select 1 from ${t.appSettings} where ${t.appSettings.key} = 'transcript:' || ${t.ads.driveFileId} and coalesce(${t.appSettings.value}->>'skipped', '') <> 'too large')`))
    .groupBy(t.ads.driveFileId);
  const batch = rows.map((r) => r.id).filter((id): id is string => !!id && !inFlight.has(id)).slice(0, limit);
  let done = 0;
  await Promise.all(batch.map(async (id) => {
    inFlight.add(id);
    try { if (await getTranscript(id)) done++; } catch (e) { console.error("warm transcript failed", id, e); lastTranscript.error = (e instanceof Error ? e.message : String(e)).slice(0, 400); } finally { inFlight.delete(id); }
  }));
  return done;
}
