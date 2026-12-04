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
