import { desc } from "drizzle-orm";
import type { Db } from "@/db";
import * as t from "@/db/schema";

export type ImportLogEntry = typeof t.importLog.$inferSelect;

/** The most recent uploads, newest first. */
export const listImports = (db: Db, limit = 8): Promise<ImportLogEntry[]> => db.select().from(t.importLog).orderBy(desc(t.importLog.uploadedAt)).limit(limit);
