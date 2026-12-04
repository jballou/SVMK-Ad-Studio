import "server-only";
import { eq } from "drizzle-orm";
import { getDb } from "@/db";
import * as t from "@/db/schema";
import { downloadDrive } from "@/lib/import/drive";
import { toCaptions, type Caption } from "./captions";

export const transcriptionConfigured = () => !!process.env.OPENAI_API_KEY;
const key = (id: string) => `transcript:${id}`;

/** An ad's spoken words with timings. Made once, on first play, and kept so nobody pays for the same file twice. */
export async function getTranscript(driveId: string): Promise<{ captions: Caption[] } | null> {
  const db = await getDb();
  const [row] = await db.select().from(t.appSettings).where(eq(t.appSettings.key, key(driveId)));
  const kept = row?.value as { captions?: Caption[] } | undefined;
  if (kept?.captions) return { captions: kept.captions };
  if (!transcriptionConfigured()) return null;

  const { bytes, name } = await downloadDrive(driveId);
  const form = new FormData();
  form.set("model", "whisper-1");
  form.set("response_format", "verbose_json");
  form.set("file", new Blob([bytes as BlobPart]), name || "audio");
  const res = await fetch("https://api.openai.com/v1/audio/transcriptions", { method: "POST", headers: { Authorization: `Bearer ${process.env.OPENAI_API_KEY}` }, body: form });
  if (!res.ok) throw new Error(`Transcription failed (${res.status}).`);
  const captions = toCaptions(((await res.json()) as { segments?: unknown }).segments);
  await db.insert(t.appSettings).values({ key: key(driveId), value: { captions } }).onConflictDoUpdate({ target: t.appSettings.key, set: { value: { captions }, updatedAt: new Date() } });
  return { captions };
}
