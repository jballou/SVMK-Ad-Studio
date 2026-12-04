import type { AdRecord } from "@/lib/ads/types";
import { derive, type Totals } from "@/lib/metrics/csv";
import { ZERO, addTotals, totalsByAd, inRange, type DailyPoint } from "./aggregate";

export type Stage = "top" | "mid" | "bottom" | "none";
export const STAGE_LABEL: Record<Stage, string> = { top: "Top of funnel", mid: "Mid funnel", bottom: "Bottom funnel", none: "No funnel stage" };
const STAGE_OF: Record<string, Stage> = { Awareness: "top", Interest: "mid", Consideration: "mid", Intent: "bottom", B2P: "bottom", P2T: "bottom", T2E: "bottom" };
const STAGE_ORDER: Stage[] = ["top", "mid", "bottom", "none"];
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

export interface Winner {
  key: string;
  /** Concept name without the date. */
  name: string;
  /** When it was designed, like "Aug '25". */
  month?: string;
  format: string;
  length?: string;
  sizes: number;
  totals: Totals;
  badges: string[];
  /** The size to show as the concept's thumbnail: one that has a picture or file, then the one with the most spend. */
  lead: AdRecord;
}
export interface StageGroup { stage: Stage; label: string; total: Totals; concepts: number; winners: Winner[] }
export interface PlatformGroup { platform: string; total: Totals; stages: StageGroup[] }

const lengthOf = (name: string) => /_(\d+)s$/.exec(name)?.[1] ? `${/_(\d+)s$/.exec(name)![1]}s` : undefined;
export function monthOf(name: string): string | undefined {
  const m = /^.+?(\d{2})(\d{4})_/.exec(name);
  if (!m) return undefined;
  const i = Number(m[1]) - 1;
  return i >= 0 && i < 12 ? `${MONTHS[i]} '${m[2].slice(2)}` : undefined;
}

const MIN_IMPRESSIONS = 1000;

/** Best concept per metric inside one stage: only one holder per badge, and only when there is something to compare. */
function award(ws: Winner[]) {
  if (ws.length < 2) return;
  const pick = (label: string, ok: (w: Winner) => boolean, score: (w: Winner) => number, higher: boolean) => {
    const c = ws.filter(ok);
    if (c.length < 2) return;
    const best = c.reduce((a, b) => ((higher ? score(b) > score(a) : score(b) < score(a)) ? b : a));
    best.badges.push(label);
  };
  pick("Highest CTR", (w) => w.totals.impressions >= MIN_IMPRESSIONS && w.totals.clicks > 0, (w) => derive(w.totals, "ctr") ?? 0, true);
  pick("Lowest CPC", (w) => w.totals.clicks > 0 && w.totals.spend > 0, (w) => derive(w.totals, "cpc") ?? Infinity, false);
  pick("Cheapest conversion", (w) => w.totals.conversions > 0 && w.totals.spend > 0, (w) => derive(w.totals, "cpa") ?? Infinity, false);
  pick("Volume leader", () => true, (w) => w.totals.spend, true);
}

/** Concepts per platform and funnel stage over a window, sizes combined, with the leaders marked. */
export function buildWinners(
  ads: AdRecord[],
  daily: DailyPoint[],
  window: { from: string; to: string },
  formatOf: (ad: AdRecord) => string,
  perStage = 6,
): PlatformGroup[] {
  const byAd = totalsByAd(inRange(daily, window.from, window.to));
  type Acc = Omit<Winner, "badges"> & { stage: Stage; platform: string; leadSpend: number };
  const hasMedia = (a: AdRecord) => !!(a.imageUrl || a.fileUrl || a.driveFileId);
  const concepts = new Map<string, Acc>();
  for (const ad of ads) {
    const t = byAd.get(ad.name);
    if (!t || t.impressions <= 0) continue;
    const stage = STAGE_OF[ad.tags.funnel ?? ""] ?? "none";
    const length = lengthOf(ad.name);
    const key = `${ad.platform}|${stage}|${ad.conceptKey}|${length ?? ""}`;
    const c = concepts.get(key);
    if (c) {
      c.totals = addTotals(c.totals, t); c.sizes += 1;
      if ((hasMedia(ad) && !hasMedia(c.lead)) || (hasMedia(ad) === hasMedia(c.lead) && t.spend > c.leadSpend)) { c.lead = ad; c.leadSpend = t.spend; }
      continue;
    }
    concepts.set(key, { key, platform: ad.platform, stage, name: ad.conceptKey, month: monthOf(ad.name), format: formatOf(ad), length, sizes: 1, totals: addTotals(ZERO, t), lead: ad, leadSpend: t.spend });
  }
  const platforms = new Map<string, Map<Stage, Acc[]>>();
  for (const c of concepts.values()) {
    const p = platforms.get(c.platform) ?? new Map<Stage, Acc[]>();
    p.set(c.stage, [...(p.get(c.stage) ?? []), c]);
    platforms.set(c.platform, p);
  }
  return [...platforms.entries()].map(([platform, stages]) => {
    const groups: StageGroup[] = STAGE_ORDER.filter((s) => stages.has(s)).map((stage) => {
      const all = stages.get(stage)!;
      const winners: Winner[] = all.slice().sort((a, b) => b.totals.spend - a.totals.spend).slice(0, perStage).map(({ stage: _s, platform: _p, leadSpend: _l, ...w }) => { void _s; void _p; void _l; return { ...w, badges: [] }; });
      award(winners);
      return { stage, label: STAGE_LABEL[stage], total: all.reduce((t, c) => addTotals(t, c.totals), ZERO), concepts: all.length, winners };
    });
    return { platform, total: groups.reduce((t, g) => addTotals(t, g.total), ZERO), stages: groups };
  }).sort((a, b) => b.total.spend - a.total.spend);
}
