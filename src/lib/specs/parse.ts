// Reads a platform's spec page (as plain text) and proposes changes to our placements. Rule-based: it finds sizes, ratios,
// character limits and safe-zone percentages near words that match a placement's name. It only suggests; an admin approves.
import type { CopyLimit, Placement } from "./platforms";
import type { SpecOverride } from "./overrides";

export interface Proposal {
  key: string;
  label: string;
  platform: string;
  /** The page text the numbers came from. */
  evidence: string;
  /** Only the fields that differ from what we have now. */
  change: SpecOverride;
  /** The page it was read from. */
  sourceUrl?: string;
}

const STOP = new Set(["the", "and", "ad", "ads", "a", "of", "in", "for", "or", "with", "on", "&", "/", "feed"]);
const PLATFORM_WORDS = new Set(["facebook", "instagram", "meta", "linkedin", "youtube", "google", "tiktok"]);
const tokens = (s: string) => s.toLowerCase().replace(/[()\/&,.-]+/g, " ").split(/\s+/).filter((t) => t && !STOP.has(t));

/** The words that tell this placement apart from the others on the page. */
function keywords(p: Placement): string[] {
  const t = new Set([...tokens(p.label), ...tokens(p.key.replace(/-/g, " "))]);
  return [...t];
}

const FIELD_WORDS: [RegExp, string[]][] = [
  [/long headline/i, ["longHeadline"]],
  [/business name|brand name|company name/i, ["businessName"]],
  [/headline|title/i, ["headline", "title"]],
  [/introductory text|intro text|intro|primary text|ad text|body|main text|post text|text/i, ["intro", "primary", "body", "text"]],
  [/description|link description/i, ["description"]],
];
const LIMIT_RE = /\b(long headline|headline|title|business name|brand name|company name|description|introductory text|intro(?: text)?|primary text|ad text|main text|post text|body(?: text)?|text)\b[^\d\n]{0,40}?(\d{1,4})\s*(?:characters|chars|char)\b/gi;
const LIMIT_REV = /(\d{1,4})\s*(?:characters|chars|char)\b[^\d\n.]{0,20}?\b(?:for|in|of|max(?:imum)?(?: for)?)?\s*(?:the |your )?(long headline|headline|title|business name|description|introductory text|intro|primary text|ad text|body|text)\b/gi;

function fieldFor(word: string, existing: string[]): string | undefined {
  for (const [re, names] of FIELD_WORDS) if (re.test(word)) return names.find((n) => existing.includes(n)) ?? (names.length === 1 ? names[0] : undefined);
  return undefined;
}

function extract(text: string, p: Placement): SpecOverride {
  const out: SpecOverride = {};
  const sizes: { w: number; h: number }[] = [];
  for (const m of text.matchAll(/(\d{3,4})\s*(?:x|×|by)\s*(\d{3,4})/gi)) {
    const w = Number(m[1]), h = Number(m[2]);
    if (w >= 50 && h >= 50 && w <= 4000 && h <= 4000 && !sizes.some((s) => s.w === w && s.h === h)) sizes.push({ w, h });
  }
  if (sizes.length && sizes.length <= 8) out.sizes = sizes;
  if (/ratio|aspect/i.test(text)) {
    const r = [...text.matchAll(/(\d+(?:\.\d+)?)\s*:\s*(\d+(?:\.\d+)?)/g)].map((m) => Number(m[1]) / Number(m[2])).filter((v) => v >= 0.2 && v <= 5);
    if (r.length) out.ratioRange = { min: Math.round(Math.min(...r) * 10000) / 10000, max: Math.round(Math.max(...r) * 10000) / 10000 };
  }
  const existing = (p.copyLimits ?? []).map((c) => c.field);
  const limits = new Map<string, number>();
  for (const m of text.matchAll(LIMIT_RE)) { const f = fieldFor(m[1], existing); if (f && !limits.has(f)) limits.set(f, Number(m[2])); }
  for (const m of text.matchAll(LIMIT_REV)) { const f = fieldFor(m[2], existing); if (f && !limits.has(f)) limits.set(f, Number(m[1])); }
  const copyLimits: CopyLimit[] = [...limits].filter(([, max]) => max > 0).map(([field, max]) => ({ field, max }));
  if (copyLimits.length) out.copyLimits = copyLimits;
  if (p.safeZone) {
    const pick = (re: RegExp, re2: RegExp) => { const m = re.exec(text) ?? re2.exec(text); return m ? Number(m[1]) / 100 : undefined; };
    const top = pick(/top[^%\n]{0,40}?(\d{1,2}(?:\.\d+)?)\s*%/i, /(\d{1,2}(?:\.\d+)?)\s*%[^%\n]{0,20}?\btop\b/i);
    const bottom = pick(/bottom[^%\n]{0,40}?(\d{1,2}(?:\.\d+)?)\s*%/i, /(\d{1,2}(?:\.\d+)?)\s*%[^%\n]{0,20}?\bbottom\b/i);
    if (top !== undefined && bottom !== undefined && top <= 0.5 && bottom <= 0.5) out.safeZone = { top, bottom };
  }
  return out;
}

const sameSizes = (a: { w: number; h: number }[], b: { w: number; h: number }[]) => a.length === b.length && a.every((s) => b.some((t) => t.w === s.w && t.h === s.h));

/** Only what actually differs from the current placement. */
function diff(p: Placement, found: SpecOverride): SpecOverride {
  const d: SpecOverride = {};
  if (found.sizes && !sameSizes(found.sizes, p.sizes)) d.sizes = found.sizes;
  if (found.copyLimits) {
    const changed = found.copyLimits.filter((c) => (p.copyLimits ?? []).find((x) => x.field === c.field)?.max !== c.max);
    if (changed.length) d.copyLimits = changed;
  }
  if (found.ratioRange && (!p.ratioRange || Math.abs(p.ratioRange.min - found.ratioRange.min) > 0.001 || Math.abs(p.ratioRange.max - found.ratioRange.max) > 0.001)) d.ratioRange = found.ratioRange;
  if (found.safeZone && (!p.safeZone || Math.abs(p.safeZone.top - found.safeZone.top) > 0.001 || Math.abs(p.safeZone.bottom - found.safeZone.bottom) > 0.001)) d.safeZone = found.safeZone;
  return d;
}

const isHeading = (l: string) => l.length <= 70 && l.length >= 3 && !/[.:;]$/.test(l) && !/\d{3,4}\s*[x×]\s*\d{3,4}/i.test(l) && !/\bcharacters\b/i.test(l);

/** Candidate passages: every line (table rows, bullets) and every heading with the lines beneath it. */
function passages(text: string): string[] {
  const lines = text.split("\n").map((l) => l.trim()).filter(Boolean);
  const out: string[] = [...lines];
  let start = -1;
  for (let i = 0; i <= lines.length; i++) {
    if (i === lines.length || isHeading(lines[i])) {
      if (start >= 0 && i - start > 1) out.push(lines.slice(start, Math.min(i, start + 25)).join("\n"));
      start = i;
    }
  }
  return out;
}

/** Proposes changes for the given placements from a page's text. Placements the page doesn't clearly mention are left out. */
export function proposeFromText(text: string, placements: Placement[]): Proposal[] {
  const ps = passages(text);
  const props: Proposal[] = [];
  for (const p of placements) {
    const kw = keywords(p);
    const own = kw.filter((k) => !PLATFORM_WORDS.has(k));
    if (own.length === 0) continue;
    let best: { score: number; text: string; found: SpecOverride } | null = null;
    for (const passage of ps) {
      // A section counts for a placement only if its heading (first line) names it; a single line counts on its own words.
      const low = passage.split("\n")[0].toLowerCase();
      const hits = own.filter((k) => new RegExp(`\\b${k.replace(/[^a-z0-9]/g, "")}`, "i").test(low)).length;
      if (hits === 0) continue;
      const score = hits / own.length;
      if (score < 0.5) continue;
      const found = extract(passage, p);
      const n = Object.keys(found).length;
      if (n === 0) continue;
      // Prefer the passage that names the placement best, then the one with more findings, then the shorter one.
      const rank = score * 10 + n - passage.length / 10000;
      if (!best || rank > best.score) best = { score: rank, text: passage, found };
    }
    if (!best) continue;
    const change = diff(p, best.found);
    if (Object.keys(change).length) props.push({ key: p.key, label: p.label, platform: p.platform, evidence: best.text.replace(/\s+/g, " ").slice(0, 240), change });
  }
  return props;
}

/** Page HTML to plain text, one line per block and one per table row (cells separated by " | "). */
export function htmlToText(html: string): string {
  const ent: Record<string, string> = { "&amp;": "&", "&lt;": "<", "&gt;": ">", "&quot;": '"', "&#39;": "'", "&nbsp;": " ", "&times;": "×", "&ndash;": "-", "&mdash;": "-" };
  return html
    .replace(/<(script|style|noscript|svg|head)[\s\S]*?<\/\1>/gi, " ")
    .replace(/<!--[\s\S]*?-->/g, " ")
    .replace(/<\/t[dh]>/gi, " | ")
    .replace(/<\/(tr|p|div|li|h[1-6]|section|article|ul|ol|table|br)>|<br\s*\/?>/gi, "\n")
    .replace(/<[^>]+>/g, " ")
    .replace(/&(amp|lt|gt|quot|#39|nbsp|times|ndash|mdash);/g, (m) => ent[m] ?? m)
    .replace(/[ \t\f\v]+/g, " ")
    .replace(/ ?\| (?:\| )+/g, " | ")
    .replace(/\n\s*\n+/g, "\n")
    .trim();
}
