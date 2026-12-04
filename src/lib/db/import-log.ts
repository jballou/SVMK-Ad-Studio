import { and, count, desc, eq, inArray, isNull, max, not, or, sql } from "drizzle-orm";
import type { Db } from "@/db";
import * as t from "@/db/schema";

export type ImportLogEntry = typeof t.importLog.$inferSelect;

/** The most recent uploads, newest first. */
export const listImports = (db: Db, limit = 8): Promise<ImportLogEntry[]> => db.select().from(t.importLog).orderBy(desc(t.importLog.uploadedAt)).limit(limit);

/** When each platform last had a file uploaded (any kind), as a YYYY-MM-DD date. */
export async function lastUploadByPlatform(db: Db): Promise<Record<string, string>> {
  const rows = await db.select({ platform: t.importLog.platform, at: max(t.importLog.uploadedAt) }).from(t.importLog).groupBy(t.importLog.platform);
  return Object.fromEntries(rows.filter((r) => r.at).map((r) => [r.platform, r.at!.toISOString().slice(0, 10)]));
}

export type Freshness = "fresh" | "warn" | "stale";
/** Whole days between two YYYY-MM-DD dates. */
export const daysBetween = (from: string, to: string) => Math.round((Date.parse(to) - Date.parse(from)) / 86_400_000);
/** 14+ days without new data is a warning, 29+ is stale. */
export const freshness = (daysOld: number): Freshness => (daysOld >= 29 ? "stale" : daysOld >= 14 ? "warn" : "fresh");

/**
 * The ad-days an upload put in place. Rows record which upload wrote each part, so that is exact; rows from before that was recorded
 * are found by the report's date instead (which can also include another upload of a report with the same date).
 */
async function reportScope(db: Db, e: ImportLogEntry) {
  const tbl = (e.period === "daily" ? t.metricsDaily : t.metricsPeriod) as typeof t.metricsDaily;
  const adIn = inArray(tbl.adId, db.select({ id: t.ads.id }).from(t.ads).where(eq(t.ads.platform, e.platform)));
  const periodOk = e.period === "daily" ? undefined : eq((tbl as unknown as typeof t.metricsPeriod).period, e.period);
  const typed = sql`exists (select 1 from jsonb_object_keys(${tbl.extra}) as k where k like 'c\\_%')`;
  const byBatch = and(adIn, e.kind === "conversions" ? eq(tbl.convBatch, e.batchId) : eq(tbl.perfBatch, e.batchId), periodOk);
  if (Number((await db.select({ n: count() }).from(tbl).where(byBatch))[0].n) > 0) return { tbl, where: byBatch, typed, exact: true };
  const date = e.reportDate;
  const byDate = date ? and(adIn, e.kind === "conversions" ? and(eq(tbl.convAsOf, date), isNull(tbl.convBatch)) : and(eq(tbl.perfAsOf, date), isNull(tbl.perfBatch)), periodOk) : sql`false`;
  return { tbl, where: byDate, typed, exact: false };
}

export interface ImportDeletePreview { file: string; platform: string; kind: string; period: string; reportDate: string | null; adDays: number; entries: number }

/** What deleting an upload would remove, for the confirmation. */
export async function previewImportDelete(db: Db, id: number): Promise<ImportDeletePreview | null> {
  const e = (await db.select().from(t.importLog).where(eq(t.importLog.id, id)).limit(1))[0];
  if (!e) return null;
  const sc = await reportScope(db, e);
  const adDays = Number((await db.select({ n: count() }).from(sc.tbl).where(sc.where))[0].n);
  const entries = sc.exact ? 1 : Number((await db.select({ n: count() }).from(t.importLog).where(sameReport(e)))[0].n);
  return { file: e.fileName ?? "", platform: e.platform, kind: e.kind, period: e.period, reportDate: e.reportDate, adDays, entries };
}

const sameReport = (e: ImportLogEntry) => and(eq(t.importLog.platform, e.platform), eq(t.importLog.kind, e.kind), eq(t.importLog.period, e.period), e.reportDate ? eq(t.importLog.reportDate, e.reportDate) : isNull(t.importLog.reportDate));

/**
 * Removes the numbers an upload's report put in place, and its log entries (every upload of the same report). A day that also has numbers
 * from another report keeps them: only this report's part is cleared. Ads the upload created stay.
 */
export async function deleteImportData(db: Db, id: number): Promise<{ adDays: number; entries: number } | null> {
  const e = (await db.select().from(t.importLog).where(eq(t.importLog.id, id)).limit(1))[0];
  if (!e) return null;
  return db.transaction(async (tx) => {
    const txd = tx as unknown as Db;
    const { tbl, where, typed, exact } = await reportScope(txd, e);
    const adDays = Number((await txd.select({ n: count() }).from(tbl).where(where))[0].n);
    // Clearing this report's part of a day: the day goes if nothing else is left on it, otherwise only these fields are zeroed.
    if (e.kind === "conversions") {
      await txd.delete(tbl).where(and(where, isNull(tbl.perfAsOf)));
      await txd.update(tbl).set({ conversions: 0, extra: sql`coalesce((select jsonb_object_agg(x.key, x.value) from jsonb_each(${tbl.extra}) as x where x.key not like 'c\\_%'), '{}'::jsonb)` as never, convAsOf: null, convBatch: null }).where(where);
    } else {
      await txd.delete(tbl).where(and(where, or(isNull(tbl.convAsOf), and(eq(tbl.convBatch, e.batchId), not(typed)), and(isNull(tbl.convBatch), eq(tbl.convAsOf, e.reportDate ?? ""), not(typed)))));
      await txd.update(tbl).set({ spend: 0, impressions: 0, clicks: 0, videoStarts: null, videoCompletions: null, perfAsOf: null, perfBatch: null }).where(where);
    }
    const gone = await txd.delete(t.importLog).where(exact ? eq(t.importLog.batchId, e.batchId) : sameReport(e)).returning({ id: t.importLog.id });
    return { adDays, entries: gone.length };
  });
}
