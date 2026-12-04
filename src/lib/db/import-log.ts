import { desc, max } from "drizzle-orm";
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
