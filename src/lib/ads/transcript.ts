import "server-only";
import { eq } from "drizzle-orm";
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
  if (!file) return null; // too large to send inline
  const { bytes, mimeType } = file;
  const google = createGoogleGenerativeAI({ apiKey: process.env.GOOGLE_GENERATIVE_AI_API_KEY });
  const { output } = await generateText({
    model: google(process.env.GEMINI_MODEL?.trim() || "gemini-flash-latest"),
    messages: [{ role: "user", content: [
      { type: "text", text: "Transcribe the speech in this audio. Return phrases of a sentence or less, each with its start and end time in seconds from the beginning. Skip music and silence. If there is no speech, return an empty list." },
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
