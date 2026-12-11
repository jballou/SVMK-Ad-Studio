// Matches an ad created from an uploaded performance report back to the DAM sheet's ad, using the naming convention
// `{Concept}{MMYYYY}_{W}x{H}` or `{Concept}{MMYYYY}_{N}s[_{ratio}]` that both sides follow (LinkedIn adds its own LI_ prefix and suffixes).
import { parseLinkedInAdName } from "./linkedin";

export interface NameKey { concept: string; month: string; width?: number; height?: number; seconds?: number }

/**
 * The Trade Desk is an omnichannel partner: its reports cover CTV, podcast (audio) and out-of-home ads too, so a report ad on `ttd`
 * can be a DAM ad filed under any of those channels, and the other way round.
 */
const TTD_CHANNELS = new Set(["ctv", "audio", "podcast", "ooh"]);
export const sameChannel = (a: string, b: string) => a === b || (a === "ttd" && TTD_CHANNELS.has(b)) || (b === "ttd" && TTD_CHANNELS.has(a));
type Placed = { platform: string; alsoOn?: string[] | null };
/** Whether a DAM ad runs on a platform's channel: its own platform, or another it is also listed under. */
export const runsOn = (d: Placed, platform: string) => sameChannel(d.platform, platform) || (d.alsoOn ?? []).some((p) => sameChannel(p, platform));

const PLATFORM_SUFFIX = /_(youtube|ttd|linkedin|meta|reddit|ctv|native|pmax)$/i;

/** Concept, month and dimensions or duration from an ad name in either platform's or the DAM's shape. Null when it doesn't follow the convention. */
export function nameKey(raw: string): NameKey | null {
  const name = raw.replace(/%20|\s+/g, "").replace(PLATFORM_SUFFIX, "");
  const li = parseLinkedInAdName(name);
  if (li?.month) return { concept: li.conceptKey.toLowerCase(), month: li.month, width: li.width, height: li.height };
  const m = /^(.+?)(\d{6})_(?:(\d{2,5})x(\d{2,5})|(\d{1,3})s)(?:_\d+-\d+)?$/i.exec(name);
  if (!m) return null;
  return { concept: m[1].toLowerCase(), month: m[2], width: m[3] ? Number(m[3]) : undefined, height: m[4] ? Number(m[4]) : undefined, seconds: m[5] ? Number(m[5]) : undefined };
}

/** Every length a DAM ad runs at: its recorded lengths, else the one in its name or Format cell. */
const lensOf = (d: { seconds?: number | null; lengths?: number[] | null }, k: NameKey) => (d.lengths?.length ? d.lengths : [k.seconds ?? d.seconds].filter((x): x is number => typeof x === "number"));

const sameShape = (a: NameKey, b: NameKey) =>
  a.concept === b.concept && a.month === b.month &&
  (a.seconds !== undefined ? a.seconds === b.seconds : a.width !== undefined && a.width === b.width && a.height === b.height);

/** Same shape at another scale, such as 300x250 and the 600x500 retina file the Trade Desk serves it as. */
const sameRatio = (a: NameKey, b: NameKey) =>
  a.concept === b.concept && a.month === b.month &&
  a.width !== undefined && a.height !== undefined && b.width !== undefined && b.height !== undefined &&
  a.width * b.height === b.width * a.height;

/**
 * The DAM ads that are this ad: same concept and month, and the same size or length. A name with a size matches on the
 * same platform (or the same channel: see `sameChannel`). A name with a length (`..._15s`) matches DAM ads of that length (from their name or their Format cell), on
 * the same platform when there is one, else on any platform, because one video file runs on several.
 */
export function damMatches<T extends { name: string; platform: string; alsoOn?: string[] | null; seconds?: number | null; lengths?: number[] | null }>(imported: { name: string; platform: string }, dam: T[]): T[] {
  const key = nameKey(imported.name);
  if (!key) return [];
  const sorted = (xs: T[]) => xs.sort((a, b) => a.name.localeCompare(b.name));
  if (key.seconds === undefined) {
    const here = dam.filter((d) => runsOn(d, imported.platform));
    const exact = here.filter((d) => { const k = nameKey(d.name); return !!k && sameShape(key, k); });
    if (exact.length) return sorted(exact);
    // No file at the listed size: a 2x (or other scale) file of the same shape is a soft match.
    return sorted(here.filter((d) => { const k = nameKey(d.name); return !!k && sameRatio(key, k); }));
  }
  const ofLength = dam.filter((d) => { const k = nameKey(d.name); return !!k && k.concept === key.concept && k.month === key.month && lensOf(d, k).includes(key.seconds as number); });
  const here = ofLength.filter((d) => runsOn(d, imported.platform));
  return sorted(here.length ? here : ofLength);
}

export interface Suggestion<T> { ad: T; reason: string }

const shape = (k: NameKey) => (k.seconds !== undefined ? `${k.seconds}s` : `${k.width}x${k.height}`);

/**
 * DAM ads that look like this ad without being a clean match: the same concept and month but another size or length, an
 * exact shape that several DAM ads share, or the same concept in another month. Best first.
 */
export function closeMatches<T extends { name: string; platform: string; alsoOn?: string[] | null; seconds?: number | null; lengths?: number[] | null }>(imported: { name: string; platform: string }, dam: T[], limit = 8): Suggestion<T>[] {
  const key = nameKey(imported.name);
  if (!key) return [];
  const out: (Suggestion<T> & { score: number })[] = [];
  for (const d of dam) {
    const k = nameKey(d.name);
    if (!k || k.concept !== key.concept) continue;
    const lens = lensOf(d, k);
    // A report row named by length is a video: a picture that happens to share its concept is never a candidate.
    if (key.seconds !== undefined && !lens.length) continue;
    const samePlatform = runsOn(d, imported.platform);
    const what = `${lens.length ? `${lens.join("/")}s ` : ""}${k.width ? `${k.width}x${k.height}` : ""}`.trim();
    if (k.month === key.month) {
      const lenOk = key.seconds === undefined || lens.includes(key.seconds);
      const exact = key.seconds !== undefined ? lenOk : sameShape(key, k) || sameRatio(key, k);
      out.push({ ad: d, score: (samePlatform ? 20 : 10) + (exact ? 5 : 0), reason: `${samePlatform ? "Same platform" : `On ${d.platform}`}, same concept and month. ${what}${key.seconds !== undefined ? (lenOk ? ": the duration matches" : `: ${key.seconds}s isn't one of its durations`) : exact ? ": same dimensions" : `, not ${shape(key)}`}` });
    } else if (samePlatform) {
      out.push({ ad: d, score: 1, reason: `Same concept on this platform, but ${k.month.slice(0, 2)}/${k.month.slice(2)} instead of ${key.month.slice(0, 2)}/${key.month.slice(2)}` });
    }
  }
  return out.sort((a, b) => b.score - a.score || a.ad.name.localeCompare(b.ad.name)).slice(0, limit).map(({ ad, reason }) => ({ ad, reason }));
}
