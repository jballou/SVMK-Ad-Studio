import type { AdRecord } from "@/lib/ads/types";
import { derive, type Totals } from "@/lib/metrics/csv";
import { CONV_PREFIX } from "@/lib/metrics/conversions";
import { addTotals, weeklySeries, ZERO, type DailyPoint } from "./aggregate";

export type Metric = "spend" | "impressions" | "ctr" | "conversions" | "cpa";
export const METRICS: { key: Metric; label: string; unit: "usd" | "compact" | "pct" | "int" }[] = [
  { key: "spend", label: "Spend", unit: "usd" },
  { key: "impressions", label: "Impressions", unit: "compact" },
  { key: "ctr", label: "CTR", unit: "pct" },
  { key: "conversions", label: "Conversions", unit: "int" },
  { key: "cpa", label: "Cost per conversion", unit: "usd" },
];
export const valueOf = (m: Metric): ((t: Totals) => number | undefined) =>
  m === "spend" ? (t) => t.spend : m === "impressions" ? (t) => t.impressions : m === "conversions" ? (t) => t.conversions : (t) => derive(t, m);

/** The ad dimensions the overview can slice spend by. */
export type Slice = "platform" | "campaign" | "funnel" | "topic" | "icp" | "geo" | "type";
export const SLICES: { key: Slice; label: string }[] = [
  { key: "platform", label: "Platform" }, { key: "campaign", label: "Campaign" }, { key: "funnel", label: "Funnel" },
  { key: "topic", label: "Topic" }, { key: "icp", label: "ICP" }, { key: "geo", label: "Geo" }, { key: "type", label: "Content type" },
];
export const NONE = "Not set";
export function sliceValues(ad: AdRecord, by: Slice): string[] {
  const one = (v?: string | null) => [v?.trim() || NONE];
  switch (by) {
    case "platform": return [ad.platform];
    case "campaign": return one(ad.campaign);
    case "funnel": return one(ad.tags.funnel);
    case "topic": return one(ad.content?.topic);
    case "type": return one(ad.content?.type);
    case "icp": return ad.tags.icp?.length ? ad.tags.icp : [NONE];
    case "geo": return ad.tags.geo?.length ? ad.tags.geo : [NONE];
  }
}

export interface SliceRow { key: string; totals: Totals; ads: number }
/** Totals per value of a dimension, biggest spend first. An ad with several values (ICPs, geos) counts toward each. */
export function sliceTotals(points: DailyPoint[], adsByName: Map<string, AdRecord>, by: Slice): SliceRow[] {
  const out = new Map<string, { totals: Totals; ads: Set<string> }>();
  for (const p of points) {
    const ad = adsByName.get(p.adName);
    if (!ad) continue;
    for (const k of sliceValues(ad, by)) {
      const e = out.get(k) ?? { totals: ZERO, ads: new Set<string>() };
      e.totals = addTotals(e.totals, p);
      e.ads.add(p.adName);
      out.set(k, e);
    }
  }
  return [...out].map(([key, e]) => ({ key, totals: e.totals, ads: e.ads.size })).sort((a, b) => b.totals.spend - a.totals.spend || a.key.localeCompare(b.key));
}

/** Video plays over the points that report them. `rate` is completions per start, or undefined when no start was reported. */
export function videoTotals(points: DailyPoint[]) {
  let starts = 0, completions = 0, reporting = 0;
  const ads = new Set<string>();
  for (const p of points) {
    if (p.videoStarts == null && p.videoCompletions == null) continue;
    starts += p.videoStarts ?? 0; completions += p.videoCompletions ?? 0; reporting++; ads.add(p.adName);
  }
  return { starts, completions, ads: ads.size, reporting, rate: starts > 0 ? (completions / starts) * 100 : undefined };
}

/** Conversions by type (free sign-up, MQL, ...), from the typed counts reports carry. */
export function conversionTypes(points: DailyPoint[]): { key: string; value: number }[] {
  const out = new Map<string, number>();
  for (const p of points) for (const [k, v] of Object.entries(p.extra ?? {})) if (k.startsWith(CONV_PREFIX) && v > 0) out.set(k.slice(CONV_PREFIX.length), (out.get(k.slice(CONV_PREFIX.length)) ?? 0) + v);
  return [...out].map(([key, value]) => ({ key, value })).sort((a, b) => b.value - a.value);
}

/** One weekly series per group, for the trend chart. */
export function weeklyBy(points: DailyPoint[], group: (p: DailyPoint) => string | undefined, metric: Metric) {
  const groups = new Map<string, DailyPoint[]>();
  for (const p of points) { const g = group(p); if (g) groups.set(g, [...(groups.get(g) ?? []), p]); }
  return [...groups].map(([name, pts]) => ({ name, points: weeklySeries(pts, valueOf(metric)).slice(0, -1) }));
}
