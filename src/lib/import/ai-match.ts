import "server-only";
import { generateText, Output } from "ai";
import { createGoogleGenerativeAI } from "@ai-sdk/google";
import { z } from "zod";

export interface AiQuery { name: string; candidates: string[] }

const STOP = new Set(["video", "design", "static", "carousel", "image", "single", "feed", "infeed", "native", "brand", "awareness", "aug", "sep", "oct", "nov", "dec", "jan", "feb", "mar", "apr", "may", "jun", "jul"]);

/** The words of a report name that could be a concept (`KnowItAll`), longest first. */
export const conceptWords = (name: string) => name.split(/[^A-Za-z]+/).filter((w) => w.length >= 5 && !STOP.has(w.toLowerCase())).sort((a, b) => b.length - a.length);

/** Ad Studio ads on the platform whose name contains the main word of this report name (e.g. `KnowItAll`). */
export function candidatesFor(name: string, adNames: string[], limit = 24): string[] {
  for (const w of conceptWords(name)) {
    const lw = w.toLowerCase();
    const hits = adNames.filter((n) => n.toLowerCase().includes(lw));
    if (hits.length) return hits.slice(0, limit);
  }
  return [];
}

export const aiMatchConfigured = () => !!process.env.GOOGLE_GENERATIVE_AI_API_KEY?.trim();

/**
 * Asks Gemini which Ad Studio ad each platform-report name is, when the names don't line up by rule.
 * Returns the chosen candidate per query (or null when none clearly fits). Failures return nulls: the import carries on without it.
 */
export async function aiMatch(queries: AiQuery[]): Promise<(string | null)[]> {
  const out: (string | null)[] = queries.map(() => null);
  if (!aiMatchConfigured() || !queries.length) return out;
  const google = createGoogleGenerativeAI({ apiKey: process.env.GOOGLE_GENERATIVE_AI_API_KEY });
  const prompt = `You match ad names from an ad platform's performance report to ads in an ad library.
Library names look like {Concept}{MMYYYY}_{WxH} (video ads share one name per size, whichever length). Report names look like LI_Video_KnowItAll082025, 30s_Design_Video_1:1_Aug_ and may carry a length (30s) and an aspect ratio (1:1 is square, 16:9 landscape, 9:16 vertical, 4:5 portrait) instead of a size.
For each report name, pick the ONE library ad that is the same creative: same concept and month, and a size whose aspect ratio fits. If no candidate clearly fits, answer null. Never guess between sizes that both fit the ratio: answer null.
${queries.map((q, i) => `#${i} report: ${q.name}\n   library: ${q.candidates.map((c, j) => `[${j}] ${c}`).join(" | ")}`).join("\n")}
Return one entry per report name: i, and pick (the library number, or null).`;
  try {
    const { output } = await generateText({
      model: google(process.env.GEMINI_MODEL?.trim() || "gemini-flash-latest"),
      messages: [{ role: "user", content: prompt }],
      output: Output.array({ element: z.object({ i: z.number(), pick: z.number().nullable() }) }),
      maxRetries: 2,
      abortSignal: AbortSignal.timeout(45_000),
    });
    for (const o of output as { i: number; pick: number | null }[]) {
      const q = queries[o.i];
      if (q && o.pick !== null && Number.isInteger(o.pick) && q.candidates[o.pick]) out[o.i] = q.candidates[o.pick];
    }
  } catch { /* leave them unplaced */ }
  return out;
}

export interface DriveInfo { name: string; w?: number; h?: number; seconds?: number }

/** Like aiMatch, but the candidates are files in Google Drive, described by name and by what the file really is (size, length). */
export async function aiMatchDrive(queries: { name: string; files: DriveInfo[] }[]): Promise<(number | null)[]> {
  const out: (number | null)[] = queries.map(() => null);
  if (!aiMatchConfigured() || !queries.length) return out;
  const google = createGoogleGenerativeAI({ apiKey: process.env.GOOGLE_GENERATIVE_AI_API_KEY });
  const prompt = `You identify which creative file in Google Drive an ad platform's report line is about.
Drive files are named like SS_Gen Biz_US_LI_Brand Awareness_30s Video_HumansProduct082026_1920x1080, and the real size and length of each file are given. A report line looks like LI_Video_KnowItAll082025, 30s_Design_Video_1:1_Aug_ and may give a length (30s) and an aspect ratio (1:1 square, 16:9 landscape, 9:16 vertical, 4:5 portrait) instead of a size.
For each report line pick the ONE file with the same concept and month, the same length, and a real size whose aspect ratio fits. Judge by the real size and length, not only the name. If no file clearly fits, or two fit equally, answer null.
${queries.map((q, i) => `#${i} report: ${q.name}\n   files: ${q.files.map((f, j) => `[${j}] ${f.name}${f.w && f.h ? ` (${f.w}x${f.h}` : " ("}${f.seconds ? `${f.w ? ", " : ""}${f.seconds}s` : ""})`).join(" | ")}`).join("\n")}
Return one entry per report line: i, and pick (the file number, or null).`;
  try {
    const { output } = await generateText({
      model: google(process.env.GEMINI_MODEL?.trim() || "gemini-flash-latest"),
      messages: [{ role: "user", content: prompt }],
      output: Output.array({ element: z.object({ i: z.number(), pick: z.number().nullable() }) }),
      maxRetries: 2,
      abortSignal: AbortSignal.timeout(45_000),
    });
    for (const o of output as { i: number; pick: number | null }[]) {
      const q = queries[o.i];
      if (q && o.pick !== null && Number.isInteger(o.pick) && q.files[o.pick]) out[o.i] = o.pick;
    }
  } catch { /* leave them unplaced */ }
  return out;
}
