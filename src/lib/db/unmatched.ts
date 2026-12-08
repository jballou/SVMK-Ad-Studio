import { and, eq, isNotNull, isNull, ne, sql } from "drizzle-orm";
import type { Db } from "@/db";
import * as t from "@/db/schema";
import { driveIdOf } from "@/lib/ads/media";
import { notDeleted } from "./live";
import { candidatesFor, conceptWords } from "@/lib/import/ai-match";
import { creativeFileInfo, driveAvailable, findCreativeFiles, type FoundFile } from "@/lib/import/drive";
import { driveFile, type DamAd } from "@/lib/import/dam";
import { importDamAds, listCampaignNames } from "./dam";
import type { MetricRow } from "@/lib/metrics/csv";
import { runPerformanceImport } from "./performance-import";

export type UnmatchedAd = Omit<typeof t.unmatchedAds.$inferSelect, "rows"> & { days: number; suggestions: string[] };

const damMissingWhere = and(notDeleted, sql`${t.ads.tags}->>'damMissing' = 'true'`);

/** What needs attention: report ads Ad Studio couldn't place, and ads made from a report that have no DAM entry (the badge in the sidebar). */
export async function countUnmatched(db: Db): Promise<number> {
  const [r] = await db.select({ n: sql<number>`count(*)::int` }).from(t.unmatchedAds).where(isNull(t.unmatchedAds.dismissedAt));
  const [d] = await db.select({ n: sql<number>`count(*)::int` }).from(t.ads).where(damMissingWhere);
  return (r?.n ?? 0) + (d?.n ?? 0);
}

/** The queue, heaviest first, each with Ad Studio ads on its platform that could be it. */
export async function listUnmatched(db: Db): Promise<{ items: UnmatchedAd[]; adsByPlatform: Record<string, string[]> }> {
  const rows = await db.select().from(t.unmatchedAds).where(isNull(t.unmatchedAds.dismissedAt)).orderBy(sql`${t.unmatchedAds.impressions} desc`, t.unmatchedAds.id);
  const ads = await db.select({ name: t.ads.name, platform: t.ads.platform }).from(t.ads).where(notDeleted);
  const adsByPlatform: Record<string, string[]> = {};
  for (const a of ads) (adsByPlatform[a.platform] ??= []).push(a.name);
  for (const k of Object.keys(adsByPlatform)) adsByPlatform[k].sort();
  const items = rows.map(({ rows: data, ...u }) => ({ ...u, days: data.length, suggestions: candidatesFor(u.name, adsByPlatform[u.platform] ?? [], 4) }));
  return { items, adsByPlatform: Object.fromEntries(Object.entries(adsByPlatform).filter(([p]) => items.some((i) => i.platform === p))) };
}

/** Takes a report ad out of the queue without importing it. It is kept (see listIgnored), so it can be put back. */
export const dismissUnmatched = (db: Db, id: number) => db.update(t.unmatchedAds).set({ dismissedAt: new Date() }).where(eq(t.unmatchedAds.id, id));
export const restoreUnmatched = (db: Db, id: number) => db.update(t.unmatchedAds).set({ dismissedAt: null }).where(eq(t.unmatchedAds.id, id));

export interface IgnoredItem { type: "report" | "deleted"; /** unmatched_ads id for a report line; the ad's name for a deleted ad. */ key: string; name: string; platform: string; at: string | null; by?: string; impressions?: number; spend?: number }

/** Everything set aside by hand: report lines dismissed from the queue, and ads deleted in Ad Studio. Newest first. */
export async function listIgnored(db: Db): Promise<IgnoredItem[]> {
  const dismissed = await db.select({ id: t.unmatchedAds.id, name: t.unmatchedAds.name, platform: t.unmatchedAds.platform, at: t.unmatchedAds.dismissedAt, impressions: t.unmatchedAds.impressions, spend: t.unmatchedAds.spend }).from(t.unmatchedAds).where(isNotNull(t.unmatchedAds.dismissedAt));
  const deleted = await db.select({ name: t.ads.name, platform: t.ads.platform, tags: t.ads.tags }).from(t.ads).where(sql`${t.ads.tags}->>'deleted' = 'true'`);
  const items: IgnoredItem[] = [
    ...dismissed.map((d) => ({ type: "report" as const, key: String(d.id), name: d.name, platform: d.platform, at: d.at?.toISOString() ?? null, impressions: d.impressions, spend: d.spend })),
    ...deleted.map((d) => ({ type: "deleted" as const, key: d.name, name: d.name, platform: d.platform, at: typeof d.tags?.deletedAt === "string" ? d.tags.deletedAt : null, by: typeof d.tags?.deletedBy === "string" ? d.tags.deletedBy : undefined })),
  ];
  return items.sort((a, b) => (b.at ?? "").localeCompare(a.at ?? ""));
}

/** Brings a deleted ad back into the gallery and reports. (A "Deleted" Status in the DAM sheet is left as it is.) */
export const restoreDeletedAd = (db: Db, name: string) => db.update(t.ads).set({ tags: sql`${t.ads.tags} - 'deleted' - 'deletedAt' - 'deletedBy'` }).where(eq(t.ads.name, name));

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

export interface DriveChoice { id: string; name: string; video: boolean; width?: number; height?: number; seconds?: number }

/** What to look for in Drive for an unplaced ad: its main concept word (`Dodgeball`, `368MissingPieces`). */
export const driveQueryFor = (name: string) => conceptWords(name.replace(/^(FB|IG|RD|LI)_/i, ""))[0] ?? "";

const choice = (f: FoundFile): DriveChoice => ({ id: f.id, name: f.name, video: f.mimeType.startsWith("video/"), width: f.width, height: f.height, seconds: f.seconds });

/** Files in Google Drive that could be this ad's creative, best guess first (same month in the name, then newest). */
export async function driveFilesForUnmatched(db: Db, id: number, query?: string): Promise<{ ok: true; query: string; files: DriveChoice[] } | { ok: false; error: string }> {
  const [u] = await db.select({ name: t.unmatchedAds.name }).from(t.unmatchedAds).where(eq(t.unmatchedAds.id, id));
  if (!u) return { ok: false, error: "That ad is no longer in the queue." };
  if (!(await driveAvailable())) return { ok: false, error: "Google Drive isn't connected. Connect it in Settings." };
  const q = (query ?? "").trim() || driveQueryFor(u.name);
  if (q.length < 3) return { ok: false, error: "Type at least three letters of the concept name to search Drive." };
  const month = /(\d{6})/.exec(u.name)?.[1];
  try {
    const files = (await findCreativeFiles(q)).sort((a, b) => Number(!!month && b.name.includes(month)) - Number(!!month && a.name.includes(month)) || (b.modifiedTime ?? "").localeCompare(a.modifiedTime ?? ""));
    return { ok: true, query: q, files: files.slice(0, 40).map(choice) };
  } catch (e) { return { ok: false, error: e instanceof Error ? e.message : "Google Drive didn't respond. Try again in a moment." }; }
}

/** `…_368MissingPieces052026_1080x1080.png` is the ad `368MissingPieces052026_1080x1080`; when the name has no size the file's real size is used. */
export function adFromDriveFile(f: DriveChoice): { name: string; conceptKey: string; width: number; height: number } | null {
  const segs = f.name.replace(/\.[A-Za-z0-9]+$/, "").split("_");
  const sized = /^(\d{2,5})x(\d{2,5})$/i.exec(segs[segs.length - 1] ?? "");
  const width = sized ? Number(sized[1]) : f.width, height = sized ? Number(sized[2]) : f.height;
  const base = [...segs].reverse().find((sg) => /[A-Za-z]\d{6}$|^\d+[A-Za-z]+\d{6}$/.test(sg));
  if (!base || !width || !height) return null;
  return { name: `${base}_${width}x${height}`, conceptKey: base.slice(0, -6), width, height };
}

/** The ad isn't in Ad Studio: make it from its Drive file (named by the file's concept, month and size, with the file as its picture), then match the numbers to it. */
async function matchWithFile(db: Db, id: number, platform: string, file: DriveChoice): Promise<{ ok: true; days: number; adName: string } | { ok: false; error: string }> {
  const made = adFromDriveFile(file);
  if (!made) return { ok: false, error: `"${file.name}" doesn't carry a concept and month (like Concept082026_1080x1080), so an ad can't be made from it. Rename it in Drive or add the ad in Asset management.` };
  const [taken] = await db.select({ platform: t.ads.platform }).from(t.ads).where(eq(t.ads.name, made.name));
  const name = taken && taken.platform !== platform ? `${made.name}_${platform}` : made.name;
  const ad: DamAd = {
    name, conceptKey: made.conceptKey, platform, width: made.width, height: made.height, adType: file.video ? "Video" : "Static", status: "paused",
    driveFileId: file.id, fileUrl: driveFile(file.id), tags: { persona: [], source: `${platform}-import` },
  };
  await importDamAds(db, [ad]);
  const r = await matchUnmatched(db, id, name);
  return r.ok ? { ...r, adName: name } : r;
}

/** From a file found by the Drive search. */
export async function matchUnmatchedToDrive(db: Db, id: number, fileId: string): Promise<{ ok: true; days: number; adName: string } | { ok: false; error: string }> {
  const [u] = await db.select({ platform: t.unmatchedAds.platform, name: t.unmatchedAds.name }).from(t.unmatchedAds).where(eq(t.unmatchedAds.id, id));
  if (!u) return { ok: false, error: "That ad is no longer in the queue." };
  const found = await driveFilesForUnmatched(db, id, driveQueryFor(u.name));
  const file = found.ok ? found.files.find((f) => f.id === fileId) : undefined;
  if (!file) return { ok: false, error: found.ok ? "That file wasn't found in Drive. Search again." : found.error };
  return matchWithFile(db, id, u.platform, file);
}

/** From a Drive link someone already has. */
export async function matchUnmatchedToDriveLink(db: Db, id: number, link: string): Promise<{ ok: true; days: number; adName: string } | { ok: false; error: string }> {
  const [u] = await db.select({ platform: t.unmatchedAds.platform }).from(t.unmatchedAds).where(eq(t.unmatchedAds.id, id));
  if (!u) return { ok: false, error: "That ad is no longer in the queue." };
  const fileId = driveIdOf(link.trim());
  if (!fileId) return { ok: false, error: "That doesn't look like a Google Drive file link. Paste the link to one image or video." };
  if (!(await driveAvailable())) return { ok: false, error: "Google Drive isn't connected. Connect it in Settings." };
  try { return await matchWithFile(db, id, u.platform, choice(await creativeFileInfo(fileId))); }
  catch (e) { return { ok: false, error: e instanceof Error ? e.message : "Google Drive didn't respond. Try again in a moment." }; }
}

export interface UnmatchedChoice { id: number; name: string; impressions: number; spend: number; days: number; period: string; kind: string; likely: boolean }

/** The unplaced report ads on this ad's platform, the ones whose names share a concept word with it first. */
export async function unmatchedForAd(db: Db, adName: string): Promise<UnmatchedChoice[]> {
  const [ad] = await db.select({ platform: t.ads.platform, conceptKey: t.concepts.conceptKey }).from(t.ads).innerJoin(t.creatives, eq(t.ads.creativeId, t.creatives.id)).innerJoin(t.concepts, eq(t.creatives.conceptId, t.concepts.id)).where(eq(t.ads.name, adName));
  if (!ad) return [];
  const key = ad.conceptKey.toLowerCase();
  const rows = await db.select().from(t.unmatchedAds).where(and(eq(t.unmatchedAds.platform, ad.platform), isNull(t.unmatchedAds.dismissedAt))).orderBy(sql`${t.unmatchedAds.impressions} desc`);
  const choices = rows.map((u) => ({ id: u.id, name: u.name, impressions: u.impressions, spend: u.spend, days: u.rows.length, period: u.period, kind: u.kind, likely: conceptWords(u.name.replace(/^(FB|IG|RD|LI)_/i, "")).some((w) => key.includes(w.toLowerCase())) }));
  return [...choices.filter((c) => c.likely), ...choices.filter((c) => !c.likely)].slice(0, 60);
}

export interface AdIssue { id: number; name: string; platform: string; campaign?: string; status: string; review?: boolean }
export type QueueItem =
  | ({ type: "report" } & UnmatchedAd)
  | ({ type: "dam" } & AdIssue)
  | ({ type: "nodata" } & AdIssue);

/**
 * Everything that needs a hand, in three types: report ads with no Ad Studio ad ("report", missing asset), ads made from a report with no
 * DAM entry ("dam", missing asset), and ads with no numbers while others on their platform have some ("nodata", missing data).
 */
export async function listQueue(db: Db): Promise<{ items: QueueItem[]; adsByPlatform: Record<string, string[]>; campaigns: string[] }> {
  const { items: reports, adsByPlatform } = await listUnmatched(db);
  const pick = { id: t.ads.id, name: t.ads.name, platform: t.ads.platform, campaign: t.ads.campaign, status: t.ads.status, tags: t.ads.tags };
  const dam = await db.select(pick).from(t.ads).where(and(damMissingWhere, eq(t.ads.isSample, false))).orderBy(t.ads.name);
  const withDaily = await db.selectDistinct({ platform: t.ads.platform }).from(t.ads).innerJoin(t.metricsDaily, eq(t.metricsDaily.adId, t.ads.id)).where(ne(t.metricsDaily.source, "sample"));
  const withPeriod = await db.selectDistinct({ platform: t.ads.platform }).from(t.ads).innerJoin(t.metricsPeriod, eq(t.metricsPeriod.adId, t.ads.id));
  const platforms = [...new Set([...withDaily, ...withPeriod].map((r) => r.platform))];
  const hasDaily = sql`exists (select 1 from metrics_daily m where m.ad_id = ${t.ads.id} and m.source <> 'sample')`;
  const hasPeriod = sql`exists (select 1 from metrics_period m where m.ad_id = ${t.ads.id})`;
  const noData = platforms.length
    ? await db.select(pick).from(t.ads).where(and(notDeleted, eq(t.ads.isSample, false), ne(t.ads.status, "draft"), sql`${t.ads.platform} in (${sql.join(platforms.map((p) => sql`${p}`), sql`, `)})`, sql`not ${hasDaily}`, sql`not ${hasPeriod}`, sql`coalesce(${t.ads.tags}->>'damMissing', '') <> 'true'`)).orderBy(t.ads.name)
    : [];
  const issue = (a: (typeof dam)[number]): AdIssue => ({ id: a.id, name: a.name, platform: a.platform, campaign: a.campaign ?? undefined, status: a.status, review: !!(a.tags as { damReview?: boolean })?.damReview });
  return {
    items: [...reports.map((r) => ({ type: "report" as const, ...r })), ...dam.map((a) => ({ type: "dam" as const, ...issue(a) })), ...noData.map((a) => ({ type: "nodata" as const, ...issue(a) }))],
    adsByPlatform,
    campaigns: await listCampaignNames(db),
  };
}
