export type PeriodKind = "weekly" | "monthly" | "quarterly";
export interface PeriodPoint { adName: string; platform: string; period: PeriodKind; day: string; spend: number; impressions: number; clicks: number; conversions: number }

/** Per-ad totals from period rows. An ad can have several granularities of the same days, so only the one with the most impressions is counted. */
export function periodTotalsByAd(points: PeriodPoint[]): Record<string, { spend: number; impressions: number; clicks: number; conversions: number }> {
  const by = new Map<string, Map<string, { spend: number; impressions: number; clicks: number; conversions: number }>>();
  for (const p of points) {
    const kinds = by.get(p.adName) ?? by.set(p.adName, new Map()).get(p.adName)!;
    const t = kinds.get(p.period) ?? kinds.set(p.period, { spend: 0, impressions: 0, clicks: 0, conversions: 0 }).get(p.period)!;
    t.spend += p.spend; t.impressions += p.impressions; t.clicks += p.clicks; t.conversions += p.conversions;
  }
  const out: Record<string, { spend: number; impressions: number; clicks: number; conversions: number }> = {};
  for (const [name, kinds] of by) out[name] = [...kinds.values()].sort((a, b) => b.impressions - a.impressions)[0];
  return out;
}
