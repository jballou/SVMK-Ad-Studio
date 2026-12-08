import { notDeleted } from "./live";
import { eq, sql } from "drizzle-orm";
import type { Db } from "@/db";
import * as t from "@/db/schema";

import type { PeriodKind, PeriodPoint } from "./periods-shared";
export type { PeriodKind, PeriodPoint };
export const PERIODS: PeriodKind[] = ["weekly", "monthly", "quarterly"];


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

export { periodTotalsByAd } from "./periods-shared";
