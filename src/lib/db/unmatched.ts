import { eq, sql } from "drizzle-orm";
import type { Db } from "@/db";
import * as t from "@/db/schema";
import { notDeleted } from "./live";
import { candidatesFor } from "@/lib/import/ai-match";
import type { MetricRow } from "@/lib/metrics/csv";
import { runPerformanceImport } from "./performance-import";

export type UnmatchedAd = Omit<typeof t.unmatchedAds.$inferSelect, "rows"> & { days: number; suggestions: string[] };

export async function countUnmatched(db: Db): Promise<number> {
  const [r] = await db.select({ n: sql<number>`count(*)::int` }).from(t.unmatchedAds);
  return r?.n ?? 0;
}

/** The queue, heaviest first, each with Ad Studio ads on its platform that could be it. */
export async function listUnmatched(db: Db): Promise<{ items: UnmatchedAd[]; adsByPlatform: Record<string, string[]> }> {
  const rows = await db.select().from(t.unmatchedAds).orderBy(sql`${t.unmatchedAds.impressions} desc`, t.unmatchedAds.id);
  const ads = await db.select({ name: t.ads.name, platform: t.ads.platform }).from(t.ads).where(notDeleted);
  const adsByPlatform: Record<string, string[]> = {};
  for (const a of ads) (adsByPlatform[a.platform] ??= []).push(a.name);
  for (const k of Object.keys(adsByPlatform)) adsByPlatform[k].sort();
  const items = rows.map(({ rows: data, ...u }) => ({ ...u, days: data.length, suggestions: candidatesFor(u.name, adsByPlatform[u.platform] ?? [], 4) }));
  return { items, adsByPlatform: Object.fromEntries(Object.entries(adsByPlatform).filter(([p]) => items.some((i) => i.platform === p))) };
}

export const dismissUnmatched = (db: Db, id: number) => db.delete(t.unmatchedAds).where(eq(t.unmatchedAds.id, id));

/** Matches an unplaced ad to an Ad Studio ad by hand: saves the link (so later files match it too) and brings in its stored numbers. */
export async function matchUnmatched(db: Db, id: number, adName: string): Promise<{ ok: true; days: number } | { ok: false; error: string }> {
  const [u] = await db.select().from(t.unmatchedAds).where(eq(t.unmatchedAds.id, id));
  if (!u) return { ok: false, error: "That ad is no longer in the queue." };
  const [ad] = await db.select({ id: t.ads.id, platform: t.ads.platform }).from(t.ads).where(eq(t.ads.name, adName));
  if (!ad) return { ok: false, error: `"${adName}" isn't an Ad Studio ad.` };
  if (ad.platform !== u.platform) return { ok: false, error: `"${adName}" is a ${ad.platform} ad; this one is from ${u.platform}.` };
  await db.insert(t.adAliases).values({ platform: u.platform, externalKey: u.externalKey, adId: ad.id }).onConflictDoUpdate({ target: [t.adAliases.platform, t.adAliases.externalKey], set: { adId: ad.id } });
  const rows = u.rows as unknown as MetricRow[];
  const typed = rows.some((r) => r.conv && Object.keys(r.conv).length > 0);
  const res = await runPerformanceImport(db, {
    platform: u.platform, rows, ads: [{ key: u.externalKey, name: u.name, impressions: u.impressions, externalId: u.externalKey === u.name ? undefined : u.externalKey }],
    kind: u.kind as "performance" | "conversions", period: u.period as "daily" | "weekly" | "monthly" | "quarterly", asOf: u.asOf ?? undefined, typed: typed || u.kind === "conversions",
    batchId: crypto.randomUUID(), fileName: `Matched by hand: ${u.name}`,
  });
  if (res.status !== "done") return { ok: false, error: "That match needs a decision the queue can't ask." };
  await db.delete(t.unmatchedAds).where(eq(t.unmatchedAds.id, id));
  return { ok: true, days: res.summary.days };
}
