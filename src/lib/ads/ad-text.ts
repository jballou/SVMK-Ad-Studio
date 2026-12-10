import "server-only";
import { and, eq, isNotNull, isNull, like, not, or, sql } from "drizzle-orm";
import { getDb } from "@/db";
import * as t from "@/db/schema";
import { driveThumbnail, fileVersions } from "@/lib/import/drive";

const PREFIX = "adtext:";
/** Reading picture text needs no key: it runs on our own server. */
export const adTextConfigured = () => true;

/** The Drive file an ad's picture comes from: its linked file, else the id in its image URL. */
export const adDriveId = (a: { driveFileId?: string; imageUrl?: string }) => a.driveFileId || /^\/api\/drive\/([\w-]+)/.exec(a.imageUrl ?? "")?.[1];

/** Words read off each ad's picture, by Drive file id. Read once (see warmAdText) and kept, so search can match copy that only exists in the image. */
export async function loadAdTexts(): Promise<Map<string, string>> {
  const db = await getDb();
  const rows = await db.select().from(t.appSettings).where(like(t.appSettings.key, `${PREFIX}%`));
  const texts = new Map(rows.map((r) => [r.key.slice(PREFIX.length), (r.value as { text?: string })?.text ?? ""]));
  // What's spoken in audio and video ads, from their kept transcripts, joins the words on screen.
  const spoken = await db.select().from(t.appSettings).where(like(t.appSettings.key, "transcript:%"));
  for (const r of spoken) {
    const id = r.key.slice("transcript:".length);
    const words = ((r.value as { captions?: { text?: string }[] })?.captions ?? []).map((c) => c.text ?? "").join(" ");
    if (words) texts.set(id, `${texts.get(id) ?? ""} ${words}`.trim());
  }
  return texts;
}

/**
 * Reads the words on a picture with open-source OCR (tesseract.js) that runs on our own server: free, needs no billing or API key,
 * and the ad never leaves our infrastructure. A small pool of workers is kept warm between reads.
 */
type OcrScheduler = import("tesseract.js").Scheduler;
let pool: Promise<OcrScheduler> | undefined;
function ocr(): Promise<OcrScheduler> {
  pool ??= (async () => {
    const { createScheduler, createWorker } = await import("tesseract.js");
    const { join } = await import("node:path");
    const scheduler = createScheduler();
    for (let n = 0; n < 2; n += 1) {
      scheduler.addWorker(await createWorker("eng", 1, {
        langPath: join(process.cwd(), "node_modules/@tesseract.js-data/eng/4.0.0_best_int"),
        cachePath: "/tmp",
      }));
    }
    return scheduler;
  })().catch((e) => { pool = undefined; throw e; });
  return pool;
}

async function readText(driveId: string): Promise<string> {
  const img = await driveThumbnail(driveId, 1280);
  if (!img) return "";
  const sharp = (await import("sharp")).default;
  // A bigger copy reads small print better. (Greyscale or contrast changes made it worse.)
  const png = await sharp(Buffer.from(img.bytes)).flatten({ background: "#ffffff" }).resize({ width: 1600, height: 1600, fit: "inside" }).png().toBuffer();
  const { data } = await (await ocr()).addJob("recognize", png);
  return data.text.replace(/\s+/g, " ").trim();
}

/** Anything with a picture to read: images, and the poster frame of a video. Audio has none. (An unchecked file type counts as a picture.) */
const isPicture = or(isNull(t.ads.fileMime), not(like(t.ads.fileMime, "audio/%")));
const inFlight = new Set<string>();
/** What went wrong in the latest read and what the latest read found, so Reload can show whether the reader works. */
const last: { error?: string; sample?: string; quota?: boolean } = {};
export const lastRead = () => ({ ...last });

/** Reads the text of pictures and videos that haven't been read yet, a few at a time. Does nothing when all are done. */
export async function warmAdText(limit = 4): Promise<number> {
  last.error = undefined; last.sample = undefined; last.quota = undefined;
  if (!adTextConfigured()) { last.error = "GOOGLE_GENERATIVE_AI_API_KEY isn't set on this server"; return 0; }
  const db = await getDb();
  const rows = await db.select({ id: t.ads.driveFileId }).from(t.ads)
    .where(and(isNotNull(t.ads.driveFileId), isPicture, eq(t.ads.isSample, false), sql`not exists (select 1 from ${t.appSettings} where ${t.appSettings.key} = ${PREFIX} || ${t.ads.driveFileId})`))
    .groupBy(t.ads.driveFileId);
  const batch = rows.map((r) => r.id).filter((id): id is string => !!id && !inFlight.has(id)).slice(0, limit);
  let done = 0;
  // Two at a time. More, plus the speech reader, ran the function out of memory (the server killed it mid-run).
  let next = 0;
  const lane = async () => { while (next < batch.length) await readOne(batch[next++]); };
  const readOne = async (id: string) => {
    inFlight.add(id);
    try {
      const v = (await fileVersions([id])).get(id);
      const text = await readText(id);
      // The flag: this ad's file is indexed, as of version `v`. It stays until the file changes or the ad's file link does (a new file id has no flag).
      await db.insert(t.appSettings).values({ key: PREFIX + id, value: { text, v } }).onConflictDoUpdate({ target: t.appSettings.key, set: { value: { text, v }, updatedAt: new Date() } });
      done++;
      if (text) last.sample = text.slice(0, 80);
    } catch (e) { console.error("ad text failed", id, e); const msg = e instanceof Error ? e.message : String(e); last.error = msg.slice(0, 400); if (/quota|rate.?limit|429|resource.?exhausted/i.test(msg)) last.quota = true; } finally { inFlight.delete(id); }
  };
  await Promise.all([lane(), lane()]);
  return done;
}

/** How many ads still have no words read: picture text for images and video posters, a transcript for audio and video. */
export async function pendingIndex(): Promise<number> {
  const db = await getDb();
  const [{ n: pics }] = await db.select({ n: sql<number>`count(distinct ${t.ads.driveFileId})::int` }).from(t.ads)
    .where(and(isNotNull(t.ads.driveFileId), isPicture, eq(t.ads.isSample, false), sql`not exists (select 1 from ${t.appSettings} where ${t.appSettings.key} = ${PREFIX} || ${t.ads.driveFileId})`));
  const [{ n: speech }] = await db.select({ n: sql<number>`count(distinct ${t.ads.driveFileId})::int` }).from(t.ads)
    .where(and(isNotNull(t.ads.driveFileId), or(like(t.ads.fileMime, "audio/%"), like(t.ads.fileMime, "video/%")), eq(t.ads.isSample, false), sql`not exists (select 1 from ${t.appSettings} where ${t.appSettings.key} = 'transcript:' || ${t.ads.driveFileId} and coalesce(${t.appSettings.value}->>'skipped', '') <> 'too large')`));
  return pics + speech;
}

/**
 * Clears the indexed flag on files whose content changed in Drive since they were read (their words and transcript are read again next).
 * Flags are otherwise permanent. A file that can't be reached keeps its flag.
 */
export async function unflagChanged(): Promise<number> {
  const db = await getDb();
  const rows = await db.select().from(t.appSettings).where(like(t.appSettings.key, `${PREFIX}%`));
  const kept = rows.map((r) => ({ id: r.key.slice(PREFIX.length), v: (r.value as { v?: string })?.v }));
  const now = await fileVersions(kept.map((k) => k.id));
  const changed = kept.filter((k) => k.v && now.get(k.id) && now.get(k.id) !== k.v).map((k) => k.id);
  for (const id of changed) {
    await db.delete(t.appSettings).where(eq(t.appSettings.key, PREFIX + id));
    await db.delete(t.appSettings).where(eq(t.appSettings.key, `transcript:${id}`));
  }
  return changed.length;
}
