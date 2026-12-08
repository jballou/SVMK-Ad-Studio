import "server-only";
import { eq } from "drizzle-orm";
import type { Db } from "@/db";
import * as t from "@/db/schema";

/** Names of ads whose report lines are all boosted posts (a "Boost" in the report name), so no paid creative of their own. */
export async function boostedAdNames(db: Db): Promise<string[]> {
  const rows = await db.select({ name: t.ads.name, key: t.adAliases.externalKey }).from(t.adAliases).innerJoin(t.ads, eq(t.ads.id, t.adAliases.adId));
  const state = new Map<string, boolean>();
  for (const r of rows) state.set(r.name, (state.get(r.name) ?? true) && /boost/i.test(r.key));
  return [...state].filter(([, boosted]) => boosted).map(([name]) => name);
}
