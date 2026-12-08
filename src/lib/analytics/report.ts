import { addTotals, rates, weeklySeries, inRange, ZERO, type DailyPoint, type Rates } from "@/lib/analytics/aggregate";
import { adTotalsInRange } from "@/lib/analytics/range-stats";
import { creativeName } from "@/lib/ads/names";
import type { AdRecord } from "@/lib/ads/types";
import type { PeriodPoint } from "@/lib/db/periods-shared";
import type { Totals } from "@/lib/metrics/csv";
import { fmtCompact, fmtMoney, fmtPct } from "@/lib/format";

export interface ReportRow { label: string; ads: number; totals: Totals; rates: Rates }
export interface TopRow { name: string; title: string; platform: string; media: string; funnel?: string; totals: Totals; rates: Rates }
export interface Report {
  from: string;
  to: string;
  totals: Totals;
  rates: Rates;
  /** Ads in scope, and how many of them have numbers in the range. */
  adsInScope: number;
  adsWithData: number;
  byPlatform: ReportRow[];
  byMedia: ReportRow[];
  byFunnel: ReportRow[];
  top: TopRow[];
  weeklyCtr: { x: string; y: number }[];
  weeklyImpressions: { x: string; y: number }[];
  highlights: string[];
}

const MIN_IMPRESSIONS = 1000;

/**
 * A report on the ads given (already narrowed by creative type, platform and funnel stage) for a date range: totals, breakdowns, the best
 * creatives and a few plain sentences to drop into a deck. `labelOf` names a platform; `mediaOf` buckets an ad's media.
 */
export function buildReport(input: { ads: AdRecord[]; daily: DailyPoint[]; period: PeriodPoint[]; from: string; to: string; mediaOf: (a: AdRecord) => string; platformLabel: (p: string) => string }): Report {
  const { ads, from, to, mediaOf, platformLabel } = input;
  const byAd = adTotalsInRange(input.daily, input.period, from, to);
  const withData = ads.filter((a) => (byAd.get(a.name)?.impressions ?? 0) > 0 || (byAd.get(a.name)?.spend ?? 0) > 0);
  const totals = withData.reduce<Totals>((t, a) => addTotals(t, byAd.get(a.name)!), ZERO);
  const slice = (key: (a: AdRecord) => string | undefined, label: (k: string) => string = (k) => k): ReportRow[] => {
    const m = new Map<string, { ads: number; totals: Totals }>();
    for (const a of withData) {
      const k = key(a);
      if (!k) continue;
      const cur = m.get(k) ?? { ads: 0, totals: ZERO };
      m.set(k, { ads: cur.ads + 1, totals: addTotals(cur.totals, byAd.get(a.name)!) });
    }
    return [...m].map(([k, v]) => ({ label: label(k), ads: v.ads, totals: v.totals, rates: rates(v.totals) })).sort((a, b) => b.totals.spend - a.totals.spend);
  };
  const byPlatform = slice((a) => a.platform, platformLabel);
  const byMedia = slice(mediaOf);
  const byFunnel = slice((a) => a.tags.funnel);
  const rows: TopRow[] = withData.map((a) => { const t = byAd.get(a.name)!; return { name: a.name, title: creativeName(a), platform: platformLabel(a.platform), media: mediaOf(a), funnel: a.tags.funnel, totals: t, rates: rates(t) }; });
  const top = [...rows].sort((a, b) => b.totals.conversions - a.totals.conversions || b.totals.impressions - a.totals.impressions).slice(0, 10);
  const names = new Set(withData.map((a) => a.name));
  const pts = inRange(input.daily, from, to).filter((p) => names.has(p.adName));
  const weeklyCtr = weeklySeries(pts, (t) => rates(t).ctr);
  const weeklyImpressions = weeklySeries(pts, (t) => t.impressions);

  const r = rates(totals);
  const highlights: string[] = [];
  if (withData.length) {
    highlights.push(`${withData.length.toLocaleString("en-US")} ads delivered ${fmtCompact(totals.impressions)} impressions on ${fmtMoney(totals.spend)} of spend, with a ${fmtPct(r.ctr)} click-through rate and ${totals.conversions.toLocaleString("en-US")} conversions${r.cpa === undefined ? "" : ` (${fmtMoney(r.cpa, 2)} each)`}.`);
    const bestCtr = [...rows].filter((x) => x.totals.impressions >= MIN_IMPRESSIONS && x.rates.ctr !== undefined).sort((a, b) => b.rates.ctr! - a.rates.ctr!)[0];
    if (bestCtr) highlights.push(`Highest click-through rate: ${bestCtr.title} on ${bestCtr.platform} at ${fmtPct(bestCtr.rates.ctr)} (${fmtCompact(bestCtr.totals.impressions)} impressions).`);
    if (top[0] && top[0].totals.conversions > 0) highlights.push(`Most conversions: ${top[0].title} on ${top[0].platform} with ${top[0].totals.conversions.toLocaleString("en-US")}${top[0].rates.cpa === undefined ? "" : ` at ${fmtMoney(top[0].rates.cpa, 2)} each`}.`);
    if (byPlatform.length > 1 && totals.spend > 0) highlights.push(`${byPlatform[0].label} took ${Math.round((byPlatform[0].totals.spend / totals.spend) * 100)}% of spend.`);
  }
  return { from, to, totals, rates: r, adsInScope: ads.length, adsWithData: withData.length, byPlatform, byMedia, byFunnel, top, weeklyCtr, weeklyImpressions, highlights };
}
