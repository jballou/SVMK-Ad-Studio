// Writes what the DAM sheet importer reads, and reads back the campaign calendar and landing pages.
import { and, eq, gte, inArray, like, lte, sql } from "drizzle-orm";
import type { Db } from "@/db";
import * as t from "@/db/schema";
import { baseAdName, driveThumb, type DamAd, type DamIndexRow, type DamLandingPage, type DamPlan } from "@/lib/import/dam";
import { parseLinkedInAdName, parseStudioName } from "@/lib/import/linkedin";
import { placementsFor } from "@/lib/specs/platforms";

const chunk = <T,>(a: T[], n: number) => Array.from({ length: Math.ceil(a.length / n) }, (_, i) => a.slice(i * n, i * n + n));

export interface DamAdSummary { created: number; updated: number; withThumbnail: number }

/**
 * Adds ads from the sheet, or fills in the file, captions, campaign and tags of ads Ad Studio already has.
 * An existing ad keeps its status and platform (performance imports know those better than a hand-kept sheet).
 */
export async function importDamAds(db: Db, ads: DamAd[]): Promise<DamAdSummary> {
  if (!ads.length) return { created: 0, updated: 0, withThumbnail: 0 };
  return db.transaction(async (tx) => {
    const names = ads.map((a) => a.name);
    const existing = new Set<string>();
    for (const part of chunk(names, 1000)) for (const r of await tx.select({ n: t.ads.name }).from(t.ads).where(inArray(t.ads.name, part))) existing.add(r.n);

    const conceptKeys = [...new Set(ads.map((a) => a.conceptKey))];
    for (const part of chunk(conceptKeys, 500)) await tx.insert(t.concepts).values(part.map((k) => ({ conceptKey: k, tags: { persona: [] } }))).onConflictDoNothing();
    const conceptId = new Map<string, number>();
    for (const part of chunk(conceptKeys, 500)) for (const c of await tx.select({ id: t.concepts.id, key: t.concepts.conceptKey }).from(t.concepts).where(inArray(t.concepts.conceptKey, part))) conceptId.set(c.key, c.id);

    const sizes = [...new Map(ads.map((a) => [`${a.conceptKey}|${a.width}|${a.height}`, a])).values()];
    for (const part of chunk(sizes, 400)) {
      await tx.insert(t.creatives).values(part.map((a) => ({ conceptId: conceptId.get(a.conceptKey)!, figmaNodeId: `dam:${a.conceptKey}:${a.width}x${a.height}`, width: a.width, height: a.height, imageUrl: a.driveFileId ? driveThumb(a.driveFileId) : null })))
        .onConflictDoUpdate({ target: [t.creatives.conceptId, t.creatives.width, t.creatives.height], set: { imageUrl: sql`coalesce(excluded.image_url, ${t.creatives.imageUrl})` } });
    }
    const ids = [...new Set(conceptId.values())];
    const creativeId = new Map<string, number>();
    for (const part of chunk(ids, 500)) for (const c of await tx.select().from(t.creatives).where(inArray(t.creatives.conceptId, part))) creativeId.set(`${c.conceptId}|${c.width}|${c.height}`, c.id);

    for (const part of chunk(ads, 300)) {
      await tx.insert(t.ads).values(part.map((a) => {
        const list = placementsFor(a.platform);
        return {
          creativeId: creativeId.get(`${conceptId.get(a.conceptKey)}|${a.width}|${a.height}`)!,
          name: a.name, platform: a.platform,
          placement: (list.find((p) => p.sizes.some((s) => s.w === a.width && s.h === a.height)) ?? list[0])?.key ?? `${a.platform}-default`,
          adType: a.adType, stage: a.stage ?? null, geo: a.geo ?? null, status: a.status, launchedAt: a.launchedAt ?? null, pausedAt: a.pausedAt ?? null,
          tags: a.tags, fileUrl: a.fileUrl ?? null, srtUrl: a.srtUrl ?? null, driveFileId: a.driveFileId ?? null, campaign: a.campaign ?? null, contentTag: a.contentTag ?? null, slides: a.slides ?? null,
        };
      })).onConflictDoUpdate({
        target: t.ads.name,
        set: {
          fileUrl: sql`coalesce(excluded.file_url, ${t.ads.fileUrl})`,
          srtUrl: sql`coalesce(excluded.srt_url, ${t.ads.srtUrl})`,
          driveFileId: sql`coalesce(excluded.drive_file_id, ${t.ads.driveFileId})`,
          campaign: sql`coalesce(excluded.campaign, ${t.ads.campaign})`,
          contentTag: sql`coalesce(excluded.content_tag, ${t.ads.contentTag})`,
          slides: sql`coalesce(excluded.slides, ${t.ads.slides})`,
          launchedAt: sql`coalesce(${t.ads.launchedAt}, excluded.launched_at)`,
          stage: sql`coalesce(${t.ads.stage}, excluded.stage)`,
          geo: sql`coalesce(${t.ads.geo}, excluded.geo)`,
          // Sheet values fill gaps; what is already stored wins.
          tags: sql`excluded.tags || ${t.ads.tags}`,
        },
      });
    }
    await mirrorToLinkedInTwins(tx as unknown as Db, ads);
    return { created: ads.filter((a) => !existing.has(a.name)).length, updated: ads.filter((a) => existing.has(a.name)).length, withThumbnail: ads.filter((a) => a.driveFileId).length };
  });
}

export async function importLandingPages(db: Db, pages: DamLandingPage[]): Promise<{ saved: number }> {
  for (const part of chunk(pages, 500)) {
    await db.insert(t.landingPages).values(part.map((p) => ({ url: p.url, geo: p.geo ?? null, funnel: p.funnel ?? null, tier: p.tier ?? null, intent: p.intent ?? null, goal: p.goal ?? null, platform: p.platform ?? null, status: p.status })))
      .onConflictDoUpdate({ target: t.landingPages.url, set: { geo: sql`excluded.geo`, funnel: sql`excluded.funnel`, tier: sql`excluded.tier`, intent: sql`excluded.intent`, goal: sql`excluded.goal`, platform: sql`excluded.platform`, status: sql`excluded.status` } });
  }
  return { saved: pages.length };
}

/** Replaces one year's calendar with the file's, so deleted rows go away too. */
export async function importCalendar(db: Db, plans: DamPlan[]): Promise<{ saved: number }> {
  const years = [...new Set(plans.map((p) => p.year))];
  await db.transaction(async (tx) => {
    if (years.length) await tx.delete(t.campaignPlans).where(inArray(t.campaignPlans.year, years));
    for (const part of chunk(plans, 500)) {
      await tx.insert(t.campaignPlans).values(part.map((p) => ({ year: p.year, launch: p.launch ?? null, campaign: p.campaign, channel: p.channel ?? null, platform: p.platform ?? null, funnel: p.funnel ?? null, format: p.format ?? null, ssScs: p.ssScs ?? null, icp: p.icp ?? null, geo: p.geo ?? null, vendor: p.vendor ?? null, notes: p.notes ?? null, variants: p.variants ?? null, totalAds: p.totalAds ?? null, status: p.status ?? null }))).onConflictDoNothing();
    }
  });
  return { saved: plans.length };
}

export type LandingPageRow = typeof t.landingPages.$inferSelect;
export type CampaignPlanRow = typeof t.campaignPlans.$inferSelect;

export const listLandingPages = (db: Db) => db.select().from(t.landingPages).orderBy(t.landingPages.url);
export const listCampaignPlans = (db: Db) => db.select().from(t.campaignPlans).orderBy(t.campaignPlans.id);
export const countAds = async (db: Db) => (await db.select({ n: sql<number>`count(*)::int` }).from(t.ads).where(eq(t.ads.isSample, false)))[0].n;

export interface Coverage { platform: string; planned: number; actual: number }

/** Planned ads (live calendar rows) against live ads, per platform. */
export function coverage(plans: Pick<CampaignPlanRow, "platform" | "totalAds" | "status">[], ads: { platform: string; status: string }[]): Coverage[] {
  const out = new Map<string, Coverage>();
  const row = (p: string) => out.get(p) ?? out.set(p, { platform: p, planned: 0, actual: 0 }).get(p)!;
  for (const p of plans) if (p.platform && /live/i.test(p.status ?? "")) row(p.platform).planned += p.totalAds ?? 0;
  for (const a of ads) if (a.status === "live") row(a.platform).actual += 1;
  return [...out.values()].sort((a, b) => b.planned - a.planned || b.actual - a.actual);
}

/** Replaces the whole Campaign Index with the file's, so campaigns removed from the sheet go away too. */
export async function importCampaignIndex(db: Db, rows: DamIndexRow[]): Promise<{ saved: number; adsMatched: number; adsMissing: string[] }> {
  const present = new Set((await db.select({ n: t.ads.name }).from(t.ads)).map((r) => baseAdName(r.n).toLowerCase()));
  await db.transaction(async (tx) => {
    await tx.delete(t.campaignIndex);
    for (const part of chunk(rows, 200)) await tx.insert(t.campaignIndex).values(part.map((r) => ({ campaign: r.campaign, ssScs: r.ssScs ?? null, geo: r.geo ?? null, month: r.month ?? null, year: r.year ?? null, funnel: r.funnel ?? null, abTest: r.abTest ?? null, icp: r.icp ?? null, platforms: r.platforms ?? null, format: r.format ?? null, placement: r.placement ?? null, adNames: r.adNames })));
  });
  const names = [...new Set(rows.flatMap((r) => r.adNames))];
  const missing = names.filter((n) => !present.has(n.toLowerCase()));
  return { saved: rows.length, adsMatched: names.length - missing.length, adsMissing: missing };
}

export type CampaignIndexRow = typeof t.campaignIndex.$inferSelect;
export const listCampaignIndex = (db: Db) => db.select().from(t.campaignIndex).orderBy(t.campaignIndex.id);

export interface CampaignAdGroup { name: string; sizes: number; cover: { name: string; width: number; height: number; imageUrl?: string; status: string; platform: string }; hasPicture: boolean }
export interface CampaignGroup { campaign: string; rows: { row: CampaignIndexRow; ads: CampaignAdGroup[]; missing: number }[]; adCount: number; pictureCount: number }

/** Campaign Index rows -> campaigns -> ads (all sizes of an ad folded into one tile), matched on the ad name. */
export function groupByCampaign(index: CampaignIndexRow[], ads: { name: string; width: number; height: number; imageUrl?: string; status: string; platform: string }[]): CampaignGroup[] {
  const byBase = new Map<string, typeof ads>();
  for (const a of ads) { const k = baseAdName(a.name).toLowerCase(); byBase.set(k, [...(byBase.get(k) ?? []), a]); }
  const out = new Map<string, CampaignGroup>();
  for (const row of index) {
    const g = out.get(row.campaign) ?? out.set(row.campaign, { campaign: row.campaign, rows: [], adCount: 0, pictureCount: 0 }).get(row.campaign)!;
    const tiles: CampaignAdGroup[] = [];
    let missing = 0;
    for (const n of row.adNames) {
      const sizes = byBase.get(n.toLowerCase());
      if (!sizes?.length) { missing += 1; continue; }
      const cover = sizes.find((s) => s.imageUrl) ?? sizes[0];
      tiles.push({ name: n, sizes: sizes.length, cover, hasPicture: !!cover.imageUrl });
    }
    g.rows.push({ row, ads: tiles, missing });
    g.adCount += tiles.length; g.pictureCount += tiles.filter((x) => x.hasPicture).length;
  }
  return [...out.values()];
}

/** The file for one size of a concept: its name ends `_{W}x{H}` before the extension; the newest wins. */
export function pickFile<F extends { name: string; modifiedTime?: string }>(files: F[], w: number, h: number): F | undefined {
  const re = new RegExp(`[_\\s-]${w}\\s?x\\s?${h}(\\.[a-z0-9]+)?$`, "i");
  return files.filter((f) => re.test(f.name)).sort((a, b) => (b.modifiedTime ?? "").localeCompare(a.modifiedTime ?? ""))[0];
}

export interface PictureSearch { searched: number; found: number; done: boolean; nextAfter: number }

/** Looks up Drive files for creatives that have no picture yet, a slice of concepts at a time (`afterConceptId` is the cursor). `search` finds a concept's files (injectable for tests). */
export async function attachDrivePictures(db: Db, search: (conceptKey: string) => Promise<{ id: string; name: string; modifiedTime?: string }[]>, afterConceptId = 0, concepts = 25): Promise<PictureSearch> {
  const missing = sql`${t.creatives.imageUrl} is null and exists (select 1 from ${t.ads} where ${t.ads.creativeId} = ${t.creatives.id} and ${t.ads.isSample} = false)`;
  const ids = (await db.selectDistinct({ id: t.creatives.conceptId }).from(t.creatives).where(sql`${missing} and ${t.creatives.conceptId} > ${afterConceptId}`).orderBy(t.creatives.conceptId).limit(concepts)).map((r) => r.id);
  if (!ids.length) return { searched: 0, found: 0, done: true, nextAfter: afterConceptId };
  const rows = await db.select({ id: t.creatives.id, w: t.creatives.width, h: t.creatives.height, conceptId: t.creatives.conceptId, key: t.concepts.conceptKey })
    .from(t.creatives).innerJoin(t.concepts, eq(t.concepts.id, t.creatives.conceptId)).where(sql`${missing} and ${inArray(t.creatives.conceptId, ids)}`);
  const byConcept = new Map<number, typeof rows>();
  for (const r of rows) byConcept.set(r.conceptId, [...(byConcept.get(r.conceptId) ?? []), r]);
  let found = 0;
  await Promise.all([...byConcept.values()].map(async (group) => {
    const files = await search(group[0].key);
    for (const c of group) {
      const f = pickFile(files, c.w, c.h);
      if (!f) continue;
      found += 1;
      await db.update(t.creatives).set({ imageUrl: driveThumb(f.id) }).where(eq(t.creatives.id, c.id));
      await db.update(t.ads).set({ driveFileId: sql`coalesce(${t.ads.driveFileId}, ${f.id})`, fileUrl: sql`coalesce(${t.ads.fileUrl}, ${"https://drive.google.com/file/d/" + f.id + "/view"})` }).where(eq(t.ads.creativeId, c.id));
    }
  }));
  return { searched: rows.length, found, done: false, nextAfter: Math.max(...ids) };
}

/** Replaces the stored ad copy with the sheet's current rows (the sheet is the source, so a re-read is exact). */
export async function replaceAdCopy(db: Db, rows: import("@/lib/import/copy").CopyRow[]) {
  await db.transaction(async (tx) => {
    await tx.delete(t.adCopy);
    for (const part of chunk(rows, 500)) await tx.insert(t.adCopy).values(part.map((r) => ({ ...r, carousel: r.carousel ?? null, charLimit: r.charLimit ?? null, cta: r.cta ?? null, geo: r.geo ?? null, url: r.url ?? null, campaign: r.campaign ?? null })));
  });
  return rows.length;
}

export async function listAdCopy(db: Db, adName: string) {
  return db.select().from(t.adCopy).where(eq(t.adCopy.adName, adName)).orderBy(t.adCopy.id);
}


/**
 * A LinkedIn performance import creates ads under the LinkedIn name (`LI_Carousel_Concept102026_Design_..._1200x1200_...`),
 * while the sheet names the same ad `Concept102026_1200x1200`. Copy the sheet's file, slides, campaign and tag onto the
 * LinkedIn-named twin (gaps only) so it previews with its real creative.
 */
async function mirrorToLinkedInTwins(db: Db, ads: DamAd[]) {
  const key = (c: string, m: string, w: number, h: number) => `${c}|${m}|${w}x${h}`;
  const byKey = new Map<string, DamAd>();
  for (const a of ads) {
    if (a.platform !== "linkedin") continue;
    const p = parseStudioName(a.name);
    if (p) byKey.set(key(p.conceptKey, p.month, p.width, p.height), a);
  }
  if (!byKey.size) return;
  for (const r of await db.select({ id: t.ads.id, name: t.ads.name }).from(t.ads).where(like(t.ads.name, "LI\\_%"))) {
    const p = parseLinkedInAdName(r.name);
    if (!p?.month || !p.width || !p.height) continue;
    const a = byKey.get(key(p.conceptKey, p.month, p.width, p.height));
    if (!a || !(a.fileUrl || a.slides?.length)) continue;
    await db.update(t.ads).set({
      fileUrl: sql`coalesce(${t.ads.fileUrl}, ${a.fileUrl ?? null})`,
      driveFileId: sql`coalesce(${t.ads.driveFileId}, ${a.driveFileId ?? null})`,
      campaign: sql`coalesce(${t.ads.campaign}, ${a.campaign ?? null})`,
      contentTag: sql`coalesce(${t.ads.contentTag}, ${a.contentTag ?? null})`,
      slides: a.slides?.length ? sql`${JSON.stringify(a.slides)}::jsonb` : t.ads.slides,
      adType: a.slides && a.slides.length > 1 ? "Carousel" : t.ads.adType,
    }).where(eq(t.ads.id, r.id));
  }
}

/** Every ad-copy line that names a landing page, for the landing page gallery. */
export async function listLandingLinks(db: Db): Promise<{ adName: string; platform: string; url: string; geo: string | null }[]> {
  const rows = await db.selectDistinct({ adName: t.adCopy.adName, platform: t.adCopy.platform, url: t.adCopy.url, geo: t.adCopy.geo }).from(t.adCopy).where(sql`${t.adCopy.url} is not null and ${t.adCopy.url} <> ''`);
  return rows.map((r) => ({ ...r, url: r.url! }));
}

/** Replaces the stored days of one metric with those in the file (a newer export of the same days wins). */
export async function saveLpSite(db: Db, metric: string, from: string, to: string, rows: { path: string; day: string; value: number }[], first: boolean) {
  if (first) await db.delete(t.lpSiteDaily).where(and(eq(t.lpSiteDaily.metric, metric), gte(t.lpSiteDaily.day, from), lte(t.lpSiteDaily.day, to)));
  for (let i = 0; i < rows.length; i += 2000) await db.insert(t.lpSiteDaily).values(rows.slice(i, i + 2000).map((r) => ({ ...r, metric }))).onConflictDoUpdate({ target: [t.lpSiteDaily.path, t.lpSiteDaily.day, t.lpSiteDaily.metric], set: { value: sql`excluded.value` } });
  return { saved: rows.length };
}

/** On-page totals per path, over every stored day. */
export async function lpSiteTotals(db: Db): Promise<Map<string, { views: number; forms: number; signups: number; has: Record<string, boolean> }>> {
  const rows = await db.select({ path: t.lpSiteDaily.path, metric: t.lpSiteDaily.metric, total: sql<number>`sum(${t.lpSiteDaily.value})::int` }).from(t.lpSiteDaily).groupBy(t.lpSiteDaily.path, t.lpSiteDaily.metric);
  const out = new Map<string, { views: number; forms: number; signups: number; has: Record<string, boolean> }>();
  for (const r of rows) {
    const o = out.get(r.path) ?? { views: 0, forms: 0, signups: 0, has: {} };
    o[r.metric as "views" | "forms" | "signups"] = r.total; o.has[r.metric] = true;
    out.set(r.path, o);
  }
  return out;
}

/** Which metrics are stored and for which days, to show what's loaded. */
export async function lpSiteCoverage(db: Db) {
  return db.select({ metric: t.lpSiteDaily.metric, from: sql<string>`min(${t.lpSiteDaily.day})`, to: sql<string>`max(${t.lpSiteDaily.day})` }).from(t.lpSiteDaily).groupBy(t.lpSiteDaily.metric);
}
