import "server-only";
import { generateText, Output } from "ai";
import { createGoogleGenerativeAI } from "@ai-sdk/google";
import { z } from "zod";

export interface AiQuery { name: string; candidates: string[] }

const STOP = new Set(["video", "design", "boost", "version", "static", "carousel", "image", "single", "feed", "infeed", "native", "brand", "awareness", "aug", "sep", "oct", "nov", "dec", "jan", "feb", "mar", "apr", "may", "jun", "jul"]);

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


const PICK = z.object({ i: z.number(), pick: z.number().nullable() });

/** Asks Gemini, retrying when it is busy (503 "high demand"): the main model, then a lighter one, then the main one again. */
async function askPicks(prompt: string, label: string): Promise<{ i: number; pick: number | null }[] | null> {
  const google = createGoogleGenerativeAI({ apiKey: process.env.GOOGLE_GENERATIVE_AI_API_KEY });
  const main = process.env.GEMINI_MODEL?.trim() || "gemini-flash-latest";
  const models = [main, "gemini-flash-lite-latest", main];
  let last = "";
  for (let n = 0; n < models.length; n += 1) {
    try {
      const { output } = await generateText({ model: google(models[n]), messages: [{ role: "user", content: prompt }], output: Output.array({ element: PICK }), maxRetries: 0, abortSignal: AbortSignal.timeout(20_000) });
      return output as { i: number; pick: number | null }[];
    } catch (e) {
      last = e instanceof Error ? e.message : String(e);
      if (n < models.length - 1) await new Promise((r) => setTimeout(r, 1_500 * (n + 1)));
    }
  }
  console.error(`${label} failed:`, last);
  return null;
}

export const aiMatchConfigured = () => !!process.env.GOOGLE_GENERATIVE_AI_API_KEY?.trim();

/**
 * Translates platform-report names into Ad Studio's naming: for each, which creative (`{Concept}{MMYYYY}`) it is, chosen from `candidates`.
 * Sizes are not part of the answer. Failures return nulls (and are logged): the import carries on without it.
 */
export async function aiMatch(queries: AiQuery[]): Promise<(string | null)[]> {
  const out: (string | null)[] = queries.map(() => null);
  if (!aiMatchConfigured() || !queries.length) return out;
  const prompt = `You translate ad names from an ad platform's performance report (LinkedIn or Meta) into an ad library's own names.
The library names a creative {Concept}{MMYYYY}, for example DodgeballStory092026 or KnowItAll082025 (a numeric content tag may come first, as in 101BFFTrusted092026). A creative exists in several sizes; ignore sizes, lengths and aspect ratios entirely.
Report names look like FB_Video_Dodgeball Boost_Design_Video__Sept_ or LI_Video_KnowItAll082025, 30s_Design_Video_1:1_Aug_ . Read them like this:
- The concept is the words after the format (In-Feed, Video, Carousel, Boost...): "Dodgeball Boost" is the Dodgeball creative boosted as a post, so "Boost", "Story", "V2" and similar words are extras, not part of a different concept.
- A trailing month word (Sept, Oct, Nov, Dec...) is when the platform ad was made. Use it to choose between months of the same concept: the library month is usually that month or the one before.
- If the name has MMYYYY, use it.
For each report name pick the ONE library creative it is. If the concept clearly matches but you must choose between months, pick the most likely. Answer null only when no candidate has the same concept.
${queries.map((q, i) => `#${i} report: ${q.name}\n   library: ${q.candidates.map((c, j) => `[${j}] ${c}`).join(" | ")}`).join("\n")}
Return one entry per report name: i, and pick (the library number, or null).`;
  for (const o of (await askPicks(prompt, "aiMatch")) ?? []) {
    const q = queries[o.i];
    if (q && o.pick !== null && Number.isInteger(o.pick) && q.candidates[o.pick]) out[o.i] = q.candidates[o.pick];
  }
  return out;
}

export interface DriveInfo { name: string; w?: number; h?: number; seconds?: number }

/** Like aiMatch, but the candidates are files in Google Drive, described by name and by what the file really is (size, length). */
export async function aiMatchDrive(queries: { name: string; files: DriveInfo[] }[]): Promise<(number | null)[]> {
  const out: (number | null)[] = queries.map(() => null);
  if (!aiMatchConfigured() || !queries.length) return out;
  const prompt = `You identify which creative file in Google Drive an ad platform's report line is about.
Drive files are named like SS_Gen Biz_US_LI_Brand Awareness_30s Video_HumansProduct082026_1920x1080, and the real size and length of each file are given. A report line looks like LI_Video_KnowItAll082025, 30s_Design_Video_1:1_Aug_ and may give a length (30s) and an aspect ratio (1:1 square, 16:9 landscape, 9:16 vertical, 4:5 portrait) instead of a size.
For each report line pick the ONE file with the same concept and month, the same length, and a real size whose aspect ratio fits. Judge by the real size and length, not only the name. If several sizes of the same creative fit equally, pick any one of them: the importer places the numbers on that creative. Answer null only when no file has the same concept.
${queries.map((q, i) => `#${i} report: ${q.name}\n   files: ${q.files.map((f, j) => `[${j}] ${f.name}${f.w && f.h ? ` (${f.w}x${f.h}` : " ("}${f.seconds ? `${f.w ? ", " : ""}${f.seconds}s` : ""})`).join(" | ")}`).join("\n")}
Return one entry per report line: i, and pick (the file number, or null).`;
  for (const o of (await askPicks(prompt, "aiMatchDrive")) ?? []) {
    const q = queries[o.i];
    if (q && o.pick !== null && Number.isInteger(o.pick) && q.files[o.pick]) out[o.i] = o.pick;
  }
  return out;
}
