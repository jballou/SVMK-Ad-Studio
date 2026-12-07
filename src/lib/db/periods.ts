import { notDeleted } from "./live";
import { eq, sql } from "drizzle-orm";
import type { Db } from "@/db";
import * as t from "@/db/schema";

export type PeriodKind = "weekly" | "monthly" | "quarterly";
export const PERIODS: PeriodKind[] = ["weekly", "monthly", "quarterly"];

export interface PeriodPoint { adName: string; platform: string; period: PeriodKind; day: string; spend: number; impressions: number; clicks: number; conversions: number }

/** Totals from weekly, monthly and quarterly exports (daily numbers live in metrics_daily). `day` is the period's first day. */
export async function getPeriodMetrics(db: Db): Promise<PeriodPoint[]> {
  const rows = await db
    .select({ adName: t.ads.name, platform: t.ads.platform, period: t.metricsPeriod.period, day: t.metricsPeriod.day, spend: t.metricsPeriod.spend, impressions: t.metricsPeriod.impressions, clicks: t.metricsPeriod.clicks, conversions: t.metricsPeriod.conversions })
    .from(t.metricsPeriod)
    .innerJoin(t.ads, eq(t.metricsPeriod.adId, t.ads.id))
    .where(notDeleted)
    .orderBy(t.metricsPeriod.day);
  return rows as PeriodPoint[];
}

export async function countPeriodRows(db: Db): Promise<number> {
  const [r] = await db.select({ n: sql<number>`count(*)::int` }).from(t.metricsPeriod);
  return r?.n ?? 0;
}

const addDays = (day: string, n: number) => new Date(Date.parse(day) + n * 86_400_000).toISOString().slice(0, 10);
/** The last day a period covers, given its first day (a month ends before the next month starts). */
export function periodEnd(day: string, period: PeriodKind): string {
  if (period === "weekly") return addDays(day, 6);
  const d = new Date(`${day}T00:00:00Z`);
  const months = period === "monthly" ? 1 : 3;
  return addDays(new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + months, 1)).toISOString().slice(0, 10), -1);
}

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
