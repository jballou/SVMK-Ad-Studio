import { eq, sql } from "drizzle-orm";
import type { Db } from "@/db";
import * as t from "@/db/schema";
import { notDeleted } from "./live";
import { candidatesFor, conceptWords } from "@/lib/import/ai-match";
import { driveConfigured, findCreativeFiles, type FoundFile } from "@/lib/import/drive";
import { driveFile, type DamAd } from "@/lib/import/dam";
import { importDamAds } from "./dam";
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

export interface DriveChoice { id: string; name: string; video: boolean; width?: number; height?: number; seconds?: number }

/** What to look for in Drive for an unplaced ad: its main concept word (`Dodgeball`, `368MissingPieces`). */
export const driveQueryFor = (name: string) => conceptWords(name.replace(/^(FB|IG|RD|LI)_/i, ""))[0] ?? "";

const choice = (f: FoundFile): DriveChoice => ({ id: f.id, name: f.name, video: f.mimeType.startsWith("video/"), width: f.width, height: f.height, seconds: f.seconds });

/** Files in Google Drive that could be this ad's creative, best guess first (same month in the name, then newest). */
export async function driveFilesForUnmatched(db: Db, id: number, query?: string): Promise<{ ok: true; query: string; files: DriveChoice[] } | { ok: false; error: string }> {
  const [u] = await db.select({ name: t.unmatchedAds.name }).from(t.unmatchedAds).where(eq(t.unmatchedAds.id, id));
  if (!u) return { ok: false, error: "That ad is no longer in the queue." };
  if (!driveConfigured()) return { ok: false, error: "Google Drive isn't connected. Connect it in Settings." };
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
export async function matchUnmatchedToDrive(db: Db, id: number, fileId: string): Promise<{ ok: true; days: number; adName: string } | { ok: false; error: string }> {
  const [u] = await db.select({ platform: t.unmatchedAds.platform, name: t.unmatchedAds.name }).from(t.unmatchedAds).where(eq(t.unmatchedAds.id, id));
  if (!u) return { ok: false, error: "That ad is no longer in the queue." };
  const found = await driveFilesForUnmatched(db, id, driveQueryFor(u.name));
  const file = found.ok ? found.files.find((f) => f.id === fileId) : undefined;
  if (!file) return { ok: false, error: found.ok ? "That file wasn't found in Drive. Search again." : found.error };
  const made = adFromDriveFile(file);
  if (!made) return { ok: false, error: "That file's name doesn't carry a concept and month (like Concept082026_1080x1080), so an ad can't be made from it. Rename it in Drive or add the ad in Asset management." };
  const [taken] = await db.select({ platform: t.ads.platform }).from(t.ads).where(eq(t.ads.name, made.name));
  const name = taken && taken.platform !== u.platform ? `${made.name}_${u.platform}` : made.name;
  const ad: DamAd = {
    name, conceptKey: made.conceptKey, platform: u.platform, width: made.width, height: made.height, adType: file.video ? "Video" : "Static", status: "paused",
    driveFileId: file.id, fileUrl: driveFile(file.id), tags: { persona: [], source: `${u.platform}-import` },
  };
  await importDamAds(db, [ad]);
  const r = await matchUnmatched(db, id, name);
  return r.ok ? { ...r, adName: name } : r;
}
