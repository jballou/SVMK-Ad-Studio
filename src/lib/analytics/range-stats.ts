import { addTotals, inRange, totalsByAd, ZERO, type DailyPoint } from "@/lib/analytics/aggregate";
import { periodTotalsByAd, type PeriodPoint } from "@/lib/db/periods-shared";
import type { Totals } from "@/lib/metrics/csv";

/**
 * Each ad's numbers between two dates. Daily rows count on their day; an ad with no daily rows in the range falls back to its weekly, monthly or
 * quarterly rows, which count whole when the period starts inside the range.
 */
export function adTotalsInRange(daily: DailyPoint[], period: PeriodPoint[], from: string, to: string): Map<string, Totals> {
  const out = totalsByAd(inRange(daily, from, to));
  const inside = period.filter((p) => p.day >= from && p.day <= to);
  for (const [name, t] of Object.entries(periodTotalsByAd(inside))) if (!out.has(name)) out.set(name, addTotals(ZERO, t));
  return out;
}
