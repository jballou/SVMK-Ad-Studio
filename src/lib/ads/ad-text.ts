import "server-only";
import { and, eq, isNotNull, like, not, or, sql } from "drizzle-orm";
import { getDb } from "@/db";
import * as t from "@/db/schema";
import { generateText } from "ai";
import { createGoogleGenerativeAI } from "@ai-sdk/google";
import { driveThumbnail, fileVersions } from "@/lib/import/drive";

const PREFIX = "adtext:";
export const adTextConfigured = () => !!process.env.GOOGLE_GENERATIVE_AI_API_KEY;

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

async function readText(driveId: string): Promise<string> {
  const img = await driveThumbnail(driveId, 1280);
  if (!img) return "";
  const google = createGoogleGenerativeAI({ apiKey: process.env.GOOGLE_GENERATIVE_AI_API_KEY });
  const { text } = await generateText({
    model: google(process.env.GEMINI_MODEL?.trim() || "gemini-flash-latest"),
    messages: [{ role: "user", content: [
      { type: "text", text: "Read every word of text visible in this ad: headline, body, buttons, labels, small print. Return only that text as plain words separated by spaces, with no commentary. If there is no text, return nothing." },
      { type: "image", image: img.bytes, mediaType: img.type },
    ] }],
    maxRetries: 3,
    abortSignal: AbortSignal.timeout(60_000),
  });
  return text.replace(/\s+/g, " ").trim();
}

const inFlight = new Set<string>();
/** What went wrong in the latest read and what the latest read found, so Reload can show whether the reader works. */
const last: { error?: string; sample?: string } = {};
export const lastRead = () => ({ ...last });

/** Reads the text of pictures and videos that haven't been read yet, a few at a time. Does nothing when all are done. */
export async function warmAdText(limit = 20): Promise<number> {
  last.error = undefined; last.sample = undefined;
  if (!adTextConfigured()) { last.error = "GOOGLE_GENERATIVE_AI_API_KEY isn't set on this server"; return 0; }
  const db = await getDb();
  const rows = await db.select({ id: t.ads.driveFileId }).from(t.ads)
    .where(and(isNotNull(t.ads.driveFileId), not(like(t.ads.fileMime, "audio/%")), eq(t.ads.isSample, false), sql`not exists (select 1 from ${t.appSettings} where ${t.appSettings.key} = ${PREFIX} || ${t.ads.driveFileId})`))
    .groupBy(t.ads.driveFileId);
  const batch = rows.map((r) => r.id).filter((id): id is string => !!id && !inFlight.has(id)).slice(0, limit);
  let done = 0;
  // Read the batch side by side: one at a time would take hours for a big library.
  await Promise.all(batch.map(async (id) => {
    inFlight.add(id);
    try {
      const v = (await fileVersions([id])).get(id);
      const text = await readText(id);
      // The flag: this ad's file is indexed, as of version `v`. It stays until the file changes or the ad's file link does (a new file id has no flag).
      await db.insert(t.appSettings).values({ key: PREFIX + id, value: { text, v } }).onConflictDoUpdate({ target: t.appSettings.key, set: { value: { text, v }, updatedAt: new Date() } });
      done++;
      if (text) last.sample = text.slice(0, 80);
    } catch (e) { console.error("ad text failed", id, e); last.error = (e instanceof Error ? e.message : String(e)).slice(0, 160); } finally { inFlight.delete(id); }
  }));
  return done;
}

/** How many ads still have no words read (picture text) or transcript (audio and video). */
export async function pendingIndex(): Promise<number> {
  const db = await getDb();
  const [{ n: pics }] = await db.select({ n: sql<number>`count(distinct ${t.ads.driveFileId})::int` }).from(t.ads)
    .where(and(isNotNull(t.ads.driveFileId), not(like(t.ads.fileMime, "audio/%")), eq(t.ads.isSample, false), sql`not exists (select 1 from ${t.appSettings} where ${t.appSettings.key} = ${PREFIX} || ${t.ads.driveFileId})`));
  const [{ n: speech }] = await db.select({ n: sql<number>`count(distinct ${t.ads.driveFileId})::int` }).from(t.ads)
    .where(and(isNotNull(t.ads.driveFileId), or(like(t.ads.fileMime, "audio/%"), like(t.ads.fileMime, "video/%")), eq(t.ads.isSample, false), sql`not exists (select 1 from ${t.appSettings} where ${t.appSettings.key} = 'transcript:' || ${t.ads.driveFileId})`));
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
