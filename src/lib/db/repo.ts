import { notDeleted } from "./live";
import { effectivePlacementKey } from "@/lib/specs/platforms";
import { and, eq, inArray, isNotNull, sql } from "drizzle-orm";
import type { AnyPgColumn } from "drizzle-orm/pg-core";
import type { Db } from "@/db";
import * as t from "@/db/schema";
import type { AdRecord, AdStatus } from "@/lib/ads/types";
import type { MetricRow, Totals } from "@/lib/metrics/csv";
import type { Benchmark, ManualChecks } from "@/lib/scorecard/build";
import { STARTER_TEMPLATES } from "@/lib/templates/intents";
import type { TemplateSpec } from "@/lib/templates/spec";
import { DEFAULT_CONFIG, type Benchmark as ScoreBenchmark, type FunnelStage, type KpiKey, type RawInputs, type ScoreConfig } from "@/lib/scoring/creative-score";
import { cleanStored, type CustomPlatform } from "@/lib/specs/custom";
import { cleanOverrides, cleanSources, type SpecOverrides, type SpecSources } from "@/lib/specs/overrides";
import { DEFAULT_GATE, DEFAULT_TAXONOMY, SETTING_KEYS, type LearningGate, type Taxonomy } from "@/lib/settings";

// All functions take the db so tests can pass an in-memory instance.
// An ad's id in the UI is its name (`{ConceptKey}{MMYYYY}_{W}x{H}`), which is unique.

/** The Drive file an ad is linked to: its recorded file ID, else the ID inside its file link. */
const linkedDriveId = (ad: { driveFileId: string | null; fileUrl: string | null }) => ad.driveFileId || /\/d\/([\w-]{10,})/.exec(ad.fileUrl ?? "")?.[1];

export async function listAds(db: Db): Promise<AdRecord[]> {
  const rows = await db
    .select({ ad: t.ads, creative: t.creatives, concept: t.concepts, template: t.templates })
    .from(t.ads)
    .innerJoin(t.creatives, eq(t.ads.creativeId, t.creatives.id))
    .innerJoin(t.concepts, eq(t.creatives.conceptId, t.concepts.id))
    .leftJoin(t.templates, eq(t.ads.templateId, t.templates.id))
    .where(notDeleted);
  return rows.map(({ ad, creative, concept, template }) => ({
    id: ad.name,
    name: ad.name,
    conceptKey: concept.conceptKey,
    platform: ad.platform as AdRecord["platform"],
    placement: effectivePlacementKey(ad.platform, ad.placement, creative.width, creative.height, ad.adType),
    width: creative.width,
    height: creative.height,
    status: ad.status,
    templateSlug: template?.slug,
    templateName: template?.name,
    adType: ad.adType,
    stage: ad.stage ?? undefined,
    geo: ad.geo ?? undefined,
    launchedAt: ad.launchedAt ?? undefined,
    pausedAt: ad.pausedAt ?? undefined,
    // A creative without a picture of its own shows its ad's linked Drive file (a manual match, a DAM link), except audio.
    imageUrl: creative.imageUrl?.replace(/^https:\/\/drive\.google\.com\/thumbnail\?id=([\w-]+).*$/, "/api/drive/$1")
      ?? (linkedDriveId(ad) && !/^audio\//.test(ad.fileMime ?? "") ? `/api/drive/${linkedDriveId(ad)}` : undefined),
    tags: { ...(ad.tags as AdRecord["tags"]), persona: (ad.tags as Partial<AdRecord["tags"]>)?.persona ?? [] },
    campaign: ad.campaign ?? concept.campaign ?? undefined,
    fileUrl: ad.fileUrl ?? undefined,
    driveFileId: ad.driveFileId ?? undefined,
    fileMime: ad.fileMime || undefined,
    srtUrl: ad.srtUrl ?? undefined,
    contentTag: ad.contentTag ?? undefined,
    slides: ad.slides ?? undefined,
    copy: concept.copy ?? undefined,
    art: concept.art ?? undefined,
    composition: ad.composition ?? undefined,
    isSample: ad.isSample,
  }));
}

export async function setAdStatus(db: Db, name: string, status: AdStatus, today: string): Promise<boolean> {
  const res = await db
    .update(t.ads)
    .set({ status, pausedAt: status === "paused" ? today : status === "live" ? null : sql`${t.ads.pausedAt}` })
    .where(eq(t.ads.name, name))
    .returning({ id: t.ads.id });
  return res.length > 0;
}

export async function getTotals(db: Db): Promise<Record<string, Totals>> {
  const rows = await db
    .select({
      name: t.ads.name,
      spend: sql<number>`coalesce(sum(${t.metricsDaily.spend}), 0)`.mapWith(Number),
      impressions: sql<number>`coalesce(sum(${t.metricsDaily.impressions}), 0)`.mapWith(Number),
      clicks: sql<number>`coalesce(sum(${t.metricsDaily.clicks}), 0)`.mapWith(Number),
      conversions: sql<number>`coalesce(sum(${t.metricsDaily.conversions}), 0)`.mapWith(Number),
    })
    .from(t.metricsDaily)
    .innerJoin(t.ads, eq(t.metricsDaily.adId, t.ads.id))
    .where(notDeleted)
    .groupBy(t.ads.name);
  return Object.fromEntries(rows.map(({ name, ...totals }) => [name, totals]));
}

const sumOrNull = (col: AnyPgColumn) =>
  sql<number | null>`sum(${col})`.mapWith((v) => (v == null ? null : Number(v)));

/** Raw inputs per ad (including video metrics) for the Creative Score. */
export async function getRawInputs(db: Db): Promise<Record<string, RawInputs>> {
  const rows = await db
    .select({
      name: t.ads.name,
      spend: sql<number>`coalesce(sum(${t.metricsDaily.spend}), 0)`.mapWith(Number),
      impressions: sql<number>`coalesce(sum(${t.metricsDaily.impressions}), 0)`.mapWith(Number),
      clicks: sql<number>`coalesce(sum(${t.metricsDaily.clicks}), 0)`.mapWith(Number),
      conversions: sql<number>`coalesce(sum(${t.metricsDaily.conversions}), 0)`.mapWith(Number),
      videoStarts: sumOrNull(t.metricsDaily.videoStarts),
      videoCompletions: sumOrNull(t.metricsDaily.videoCompletions),
    })
    .from(t.metricsDaily)
    .innerJoin(t.ads, eq(t.metricsDaily.adId, t.ads.id))
    .where(notDeleted)
    .groupBy(t.ads.name);
  return Object.fromEntries(rows.map(({ name, ...raw }) => [name, raw]));
}

export interface UnmatchedAd {
  /** What the platform calls it: its ID when the export has one, otherwise the ad name. */
  key: string;
  name: string;
  externalId?: string;
  rows: number;
  impressions: number;
  spend: number;
}

export interface ImportSummary {
  imported: number;
  unmatchedNames: string[];
  unmatched: UnmatchedAd[];
}

/**
 * Upserts daily rows by (ad, day). Sample rows for the touched ads are replaced by real data.
 * With a `platform`, rows are also matched through saved links (by the platform's ID, then by its name).
 */
export async function importMetricRows(db: Db, rows: MetricRow[], source = "csv", platform?: string): Promise<ImportSummary> {
  const names = [...new Set(rows.map((r) => r.adName))];
  const ads = names.length ? await db.select({ id: t.ads.id, name: t.ads.name }).from(t.ads).where(inArray(t.ads.name, names)) : [];
  const idByName = new Map(ads.map((a) => [a.name, a.id]));
  const idByKey = new Map<string, number>();
  if (platform) {
    const keys = [...new Set(rows.flatMap((r) => [r.adName, r.externalId].filter((k): k is string => !!k)))];
    const links = keys.length ? await db.select().from(t.adAliases).where(and(eq(t.adAliases.platform, platform), inArray(t.adAliases.externalKey, keys))) : [];
    for (const l of links) idByKey.set(l.externalKey, l.adId);
  }
  const resolve = (r: MetricRow) => idByName.get(r.adName) ?? (r.externalId ? idByKey.get(r.externalId) : undefined) ?? idByKey.get(r.adName);
  const matched: { r: MetricRow; adId: number }[] = [];
  const unmatched = new Map<string, UnmatchedAd>();
  for (const r of rows) {
    const adId = resolve(r);
    if (adId !== undefined) { matched.push({ r, adId }); continue; }
    const key = r.externalId ?? r.adName;
    const u = unmatched.get(key) ?? { key, name: r.adName, externalId: r.externalId, rows: 0, impressions: 0, spend: 0 };
    u.rows++; u.impressions += r.impressions; u.spend += r.spend;
    unmatched.set(key, u);
  }

  // Several platform ads (different IDs, or the same creative in several ad sets) can map to one Ad Studio ad:
  // add them up per (ad, day) so none overwrites another.
  const merged = new Map<string, { r: MetricRow; adId: number }>();
  for (const m of matched) {
    const k = `${m.adId}|${m.r.day}`;
    const cur = merged.get(k);
    if (!cur) { merged.set(k, { adId: m.adId, r: { ...m.r } }); continue; }
    cur.r.spend += m.r.spend; cur.r.impressions += m.r.impressions; cur.r.clicks += m.r.clicks; cur.r.conversions += m.r.conversions;
    if (m.r.videoStarts !== undefined) cur.r.videoStarts = (cur.r.videoStarts ?? 0) + m.r.videoStarts;
    if (m.r.videoCompletions !== undefined) cur.r.videoCompletions = (cur.r.videoCompletions ?? 0) + m.r.videoCompletions;
  }
  const touched = [...new Set(matched.map((m) => m.adId))];
  await db.transaction(async (tx) => {
    if (touched.length) await tx.delete(t.metricsDaily).where(and(inArray(t.metricsDaily.adId, touched), eq(t.metricsDaily.source, "sample")));
    for (const { r, adId } of merged.values()) {
      const v = { adId, day: r.day, spend: r.spend, impressions: r.impressions, clicks: r.clicks, conversions: r.conversions, videoStarts: r.videoStarts ?? null, videoCompletions: r.videoCompletions ?? null, source };
      await tx.insert(t.metricsDaily).values(v).onConflictDoUpdate({ target: [t.metricsDaily.adId, t.metricsDaily.day], set: v });
    }
  });
  const list = [...unmatched.values()].sort((a, b) => b.impressions - a.impressions);
  return { imported: merged.size, unmatchedNames: list.map((u) => u.name), unmatched: list };
}

/** Saves "this platform ad is that Ad Studio ad" so future imports match it. False when the ad doesn't exist. */
export async function linkExternalAd(db: Db, platform: string, externalKey: string, adName: string): Promise<boolean> {
  const [ad] = await db.select({ id: t.ads.id, platform: t.ads.platform }).from(t.ads).where(eq(t.ads.name, adName));
  if (!ad || ad.platform !== platform) return false;
  await db.insert(t.adAliases).values({ platform, externalKey, adId: ad.id }).onConflictDoUpdate({ target: [t.adAliases.platform, t.adAliases.externalKey], set: { adId: ad.id } });
  return true;
}

export async function getBenchmarks(db: Db): Promise<Benchmark[]> {
  const rows = await db.select().from(t.benchmarks);
  return rows.map((b) => ({ platform: b.platform, funnel: b.funnel, metric: b.metric as Benchmark["metric"], value: b.value, direction: b.direction, tier: b.tier, source: b.source ?? undefined }));
}

/** What people have ticked or unticked (inferred answers are kept apart, under `_auto`). */
export async function getChecks(db: Db, period: string): Promise<Record<string, ManualChecks>> {
  const rows = await db
    .select({ name: t.ads.name, checks: t.scorecards.checks })
    .from(t.scorecards)
    .innerJoin(t.ads, eq(t.scorecards.adId, t.ads.id))
    .where(and(eq(t.scorecards.period, period), notDeleted));
  return Object.fromEntries(rows.map((r) => { const { _auto, ...human } = r.checks as Record<string, unknown>; void _auto; return [r.name, human as ManualChecks]; }));
}

/** The AI's answers for an ad's landing page, CTA and ICP criteria. */
export async function getAiAssessments(db: Db, period: string): Promise<Record<string, import("@/lib/scorecard/infer").Assessments>> {
  const rows = await db
    .select({ name: t.ads.name, checks: t.scorecards.checks })
    .from(t.scorecards)
    .innerJoin(t.ads, eq(t.scorecards.adId, t.ads.id))
    .where(and(eq(t.scorecards.period, period), notDeleted));
  return Object.fromEntries(rows.map((r) => [r.name, ((r.checks as Record<string, unknown>)._auto ?? {}) as import("@/lib/scorecard/infer").Assessments]));
}

async function mergeIntoChecks(db: Db, name: string, period: string, patch: (cur: Record<string, unknown>) => Record<string, unknown>): Promise<boolean> {
  const [ad] = await db.select({ id: t.ads.id }).from(t.ads).where(eq(t.ads.name, name));
  if (!ad) return false;
  const [row] = await db.select({ checks: t.scorecards.checks }).from(t.scorecards).where(and(eq(t.scorecards.adId, ad.id), eq(t.scorecards.period, period)));
  const checks = patch((row?.checks ?? {}) as Record<string, unknown>) as Record<string, boolean | null>;
  await db.insert(t.scorecards).values({ adId: ad.id, period, checks }).onConflictDoUpdate({ target: [t.scorecards.adId, t.scorecards.period], set: { checks } });
  return true;
}

/** A person's answer. Only the criteria sent change; the rest, and the AI's notes, stay. */
export const saveChecks = (db: Db, name: string, period: string, checks: ManualChecks) => mergeIntoChecks(db, name, period, (cur) => ({ ...cur, ...checks }));

export const saveAiAssessments = (db: Db, name: string, period: string, auto: import("@/lib/scorecard/infer").Assessments) =>
  mergeIntoChecks(db, name, period, (cur) => ({ ...cur, _auto: { ...((cur._auto as object) ?? {}), ...auto } }));

/** Calendar quarter label, e.g. 2026-Q4. */
export function periodFor(isoDate: string): string {
  const [y, m] = isoDate.split("-").map(Number);
  return `${y}-Q${Math.ceil(m / 3)}`;
}

export interface DailyPoint {
  adName: string;
  day: string;
  spend: number;
  impressions: number;
  clicks: number;
  conversions: number;
  videoStarts?: number | null;
  videoCompletions?: number | null;
  /** Typed conversion counts (`c_<key>`) and anything else a report broke out. */
  extra?: Record<string, number> | null;
}

/** Every daily metric row (the dummy dataset is a few thousand rows). */
export async function getDailyMetrics(db: Db): Promise<DailyPoint[]> {
  const rows = await db
    .select({ adName: t.ads.name, day: t.metricsDaily.day, spend: t.metricsDaily.spend, impressions: t.metricsDaily.impressions, clicks: t.metricsDaily.clicks, conversions: t.metricsDaily.conversions, videoStarts: t.metricsDaily.videoStarts, videoCompletions: t.metricsDaily.videoCompletions, extra: t.metricsDaily.extra })
    .from(t.metricsDaily)
    .innerJoin(t.ads, eq(t.metricsDaily.adId, t.ads.id))
    .where(notDeleted)
    .orderBy(t.metricsDaily.day);
  return rows;
}

export async function listExperiments(db: Db) {
  return db.select().from(t.experiments).orderBy(sql`${t.experiments.startedAt} desc`);
}

export async function listBatches(db: Db, opts: { includeSample?: boolean } = {}) {
  const rows = await db.select().from(t.batches).orderBy(sql`${t.batches.createdAt} desc`);
  return opts.includeSample === false ? rows.filter((b) => !b.isSample) : rows;
}

export async function updateAdTags(db: Db, name: string, tags: AdRecord["tags"]): Promise<boolean> {
  const res = await db.update(t.ads).set({ tags }).where(eq(t.ads.name, name)).returning({ id: t.ads.id });
  return res.length > 0;
}

export interface NewBatchAd {
  conceptKey: string;
  placement: string;
  platform: string;
  width: number;
  height: number;
  name: string;
  tags: AdRecord["tags"];
  composition?: AdRecord["composition"];
  /** Creative-intent template slug. */
  templateSlug?: string;
}

/** Creates a draft batch: ensures each concept has creatives and inserts draft ads for the chosen sizes. */
export async function createBatch(
  db: Db,
  input: { name: string; createdBy: string; ads: NewBatchAd[]; concepts: { key: string; campaign?: string; copy?: AdRecord["copy"]; art?: AdRecord["art"]; tags: AdRecord["tags"] }[]; placements: string[] },
): Promise<{ batchId: number; created: number; skipped: string[] }> {
  return db.transaction(async (tx) => {
    const conceptIds = new Map<string, number>();
    for (const c of input.concepts) {
      const [row] = await tx
        .insert(t.concepts)
        .values({ conceptKey: c.key, campaign: c.campaign, copy: c.copy, art: c.art, tags: c.tags })
        .onConflictDoUpdate({ target: t.concepts.conceptKey, set: { campaign: c.campaign ?? sql`${t.concepts.campaign}`, copy: c.copy ?? sql`${t.concepts.copy}` } })
        .returning({ id: t.concepts.id });
      conceptIds.set(c.key, row.id);
    }
    const templateIds = new Map((await tx.select({ id: t.templates.id, slug: t.templates.slug }).from(t.templates)).map((r) => [r.slug, r.id]));
    let created = 0;
    const skipped: string[] = [];
    for (const a of input.ads) {
      const [exists] = await tx.select({ id: t.ads.id }).from(t.ads).where(eq(t.ads.name, a.name));
      if (exists) { skipped.push(a.name); continue; }
      const [creative] = await tx
        .insert(t.creatives)
        .values({ conceptId: conceptIds.get(a.conceptKey)!, figmaNodeId: `batch:${a.conceptKey}:${a.width}x${a.height}`, width: a.width, height: a.height })
        .onConflictDoUpdate({ target: [t.creatives.conceptId, t.creatives.width, t.creatives.height], set: { syncedAt: new Date() } })
        .returning({ id: t.creatives.id });
      await tx.insert(t.ads).values({ creativeId: creative.id, name: a.name, platform: a.platform, placement: a.placement, status: "draft", tags: a.tags, composition: a.composition, templateId: a.templateSlug ? templateIds.get(a.templateSlug) ?? null : null });
      created++;
    }
    const [batch] = await tx
      .insert(t.batches)
      .values({ name: input.name, status: "generated", createdBy: input.createdBy, adCount: created, config: { concepts: input.concepts.map((c) => c.key), placements: input.placements } })
      .returning({ id: t.batches.id });
    return { batchId: batch.id, created, skipped };
  });
}

async function getSetting<T>(db: Db, key: string, fallback: T): Promise<T> {
  const [row] = await db.select().from(t.appSettings).where(eq(t.appSettings.key, key));
  return row ? ({ ...fallback, ...(row.value as object) } as T) : fallback;
}

async function putSetting(db: Db, key: string, value: object) {
  await db.insert(t.appSettings).values({ key, value }).onConflictDoUpdate({ target: t.appSettings.key, set: { value, updatedAt: new Date() } });
}

/** Whether the demo ads and numbers show for everyone. Off unless an admin turns it on. */
export const getDummyData = async (db: Db) => (await getSetting<{ on: boolean }>(db, "dummy_data", { on: false })).on;
export const saveDummyData = (db: Db, on: boolean) => putSetting(db, "dummy_data", { on });
export const getGate = (db: Db) => getSetting<LearningGate>(db, SETTING_KEYS.gate, DEFAULT_GATE);
export const saveGate = (db: Db, gate: LearningGate) => putSetting(db, SETTING_KEYS.gate, gate);
export const getTaxonomy = (db: Db) => getSetting<Taxonomy>(db, SETTING_KEYS.taxonomy, DEFAULT_TAXONOMY);
export async function getCustomPlatforms(db: Db): Promise<CustomPlatform[]> {
  const row = await getSetting<{ platforms?: unknown }>(db, SETTING_KEYS.platforms, {});
  return cleanStored(row.platforms);
}
export const saveCustomPlatforms = (db: Db, platforms: CustomPlatform[]) => putSetting(db, SETTING_KEYS.platforms, { platforms });
export const getSpecOverrides = async (db: Db): Promise<SpecOverrides> => {
  const [row] = await db.select().from(t.appSettings).where(eq(t.appSettings.key, SETTING_KEYS.specOverrides));
  return cleanOverrides(row?.value);
};
export const saveSpecOverrides = (db: Db, o: SpecOverrides) => putSetting(db, SETTING_KEYS.specOverrides, o);
export const getSpecSources = async (db: Db): Promise<SpecSources> => {
  const [row] = await db.select().from(t.appSettings).where(eq(t.appSettings.key, SETTING_KEYS.specSources));
  return cleanSources(row?.value);
};
export const saveSpecSources = (db: Db, s: SpecSources) => putSetting(db, SETTING_KEYS.specSources, s);
export const saveTaxonomy = (db: Db, tax: Taxonomy) => putSetting(db, SETTING_KEYS.taxonomy, tax);

export interface BenchmarkRow extends Benchmark {
  id: number;
  asOf?: string;
}

export async function listBenchmarkRows(db: Db): Promise<BenchmarkRow[]> {
  const rows = await db.select().from(t.benchmarks).orderBy(t.benchmarks.platform, t.benchmarks.funnel, t.benchmarks.tier);
  return rows.map((b) => ({ id: b.id, platform: b.platform, funnel: b.funnel, metric: b.metric as Benchmark["metric"], value: b.value, direction: b.direction, tier: b.tier, source: b.source ?? undefined, asOf: b.asOf ?? undefined }));
}

export async function addBenchmark(db: Db, b: Omit<Benchmark, "source"> & { source: string; asOf: string }): Promise<number> {
  const [row] = await db.insert(t.benchmarks).values(b).returning({ id: t.benchmarks.id });
  return row.id;
}

export async function deleteBenchmark(db: Db, id: number): Promise<boolean> {
  const res = await db.delete(t.benchmarks).where(eq(t.benchmarks.id, id)).returning({ id: t.benchmarks.id });
  return res.length > 0;
}

export type AssetRow = typeof t.assets.$inferSelect;

export async function insertAsset(db: Db, row: typeof t.assets.$inferInsert): Promise<AssetRow> {
  const [r] = await db.insert(t.assets).values(row).returning();
  return r;
}

export async function getAssetRow(db: Db, id: string): Promise<AssetRow | undefined> {
  const [r] = await db.select().from(t.assets).where(eq(t.assets.id, id));
  return r;
}

export async function listAssetRows(db: Db, kind?: "photo" | "product"): Promise<AssetRow[]> {
  const q = db.select().from(t.assets);
  return (kind ? q.where(eq(t.assets.kind, kind)) : q).orderBy(sql`${t.assets.createdAt} desc`).limit(200);
}

export async function setAssetApproved(db: Db, id: string, approved: boolean): Promise<boolean> {
  const res = await db.update(t.assets).set({ approved }).where(eq(t.assets.id, id)).returning({ id: t.assets.id });
  return res.length > 0;
}

export async function deleteAssetRow(db: Db, id: string): Promise<AssetRow | undefined> {
  const [r] = await db.delete(t.assets).where(eq(t.assets.id, id)).returning();
  return r;
}

// ---- Creative Score settings and benchmarks ----

export const getScoreConfig = (db: Db) => getSetting<ScoreConfig>(db, "score_config", DEFAULT_CONFIG);
export const saveScoreConfig = (db: Db, cfg: ScoreConfig) => putSetting(db, "score_config", cfg);

export interface ScoreBenchmarkRow extends ScoreBenchmark {
  id: number;
  periodStart?: string;
  periodEnd?: string;
}

const toScoreBenchmark = (b: typeof t.scoreBenchmarks.$inferSelect): ScoreBenchmarkRow => ({
  id: b.id,
  platform: b.platform,
  adType: b.adType,
  stage: b.stage as FunnelStage,
  geo: b.geo,
  kpis: b.kpis as Partial<Record<KpiKey, number>>,
  status: b.dataStatus,
  sampleAds: b.sampleAds ?? undefined,
  source: b.source ?? undefined,
  periodStart: b.periodStart ?? undefined,
  periodEnd: b.periodEnd ?? undefined,
});

export async function listScoreBenchmarks(db: Db): Promise<ScoreBenchmarkRow[]> {
  const rows = await db.select().from(t.scoreBenchmarks).orderBy(t.scoreBenchmarks.platform, t.scoreBenchmarks.adType, t.scoreBenchmarks.stage, t.scoreBenchmarks.geo);
  return rows.map(toScoreBenchmark);
}

/** Insert or replace the row for (platform, ad type, stage, geo). */
export async function upsertScoreBenchmark(db: Db, b: Omit<ScoreBenchmarkRow, "id">): Promise<number> {
  const geoMatch = b.geo == null ? sql`${t.scoreBenchmarks.geo} is null` : eq(t.scoreBenchmarks.geo, b.geo);
  const values = {
    platform: b.platform, adType: b.adType, stage: b.stage, geo: b.geo, kpis: b.kpis as Record<string, number>,
    dataStatus: b.status, sampleAds: b.sampleAds ?? null, source: b.source ?? null, periodStart: b.periodStart ?? null, periodEnd: b.periodEnd ?? null,
  };
  return db.transaction(async (tx) => {
    const [existing] = await tx.select({ id: t.scoreBenchmarks.id }).from(t.scoreBenchmarks)
      .where(and(eq(t.scoreBenchmarks.platform, b.platform), eq(t.scoreBenchmarks.adType, b.adType), eq(t.scoreBenchmarks.stage, b.stage), geoMatch));
    if (existing) { await tx.update(t.scoreBenchmarks).set(values).where(eq(t.scoreBenchmarks.id, existing.id)); return existing.id; }
    const [row] = await tx.insert(t.scoreBenchmarks).values(values).returning({ id: t.scoreBenchmarks.id });
    return row.id;
  });
}

export async function deleteScoreBenchmark(db: Db, id: number): Promise<boolean> {
  const res = await db.delete(t.scoreBenchmarks).where(eq(t.scoreBenchmarks.id, id)).returning({ id: t.scoreBenchmarks.id });
  return res.length > 0;
}

// ---- Templates (named for creative intent) ----

export interface TemplateRow {
  id: number;
  slug: string;
  name: string;
  description?: string;
  status: "draft" | "published";
  layout: "left" | "center" | "bottom";
  supports: { photo: boolean; product: boolean };
  /** Set on templates made with the creator (they carry a spec). */
  intent?: string;
  campaign?: string;
  funnels: string[];
  personas: string[];
  icps: string[];
  geos: string[];
  offers: string[];
  platforms: string[];
  figmaUrl?: string;
  spec?: TemplateSpec;
  thumb?: string;
  version: number;
  createdBy?: string;
  updatedAt?: string;
}

export async function listTemplates(db: Db): Promise<TemplateRow[]> {
  const rows = await db.select().from(t.templates).orderBy(t.templates.id);
  return rows.map(toTemplateRow);
}

const toTemplateRow = (r: typeof t.templates.$inferSelect): TemplateRow => ({
  id: r.id, slug: r.slug, name: r.name, description: r.description ?? undefined, status: r.status, layout: r.layout, supports: r.supports,
  intent: r.intent ?? undefined, campaign: r.campaign ?? undefined, funnels: r.funnels, personas: r.personas, icps: r.icps, geos: r.geos, offers: r.offers, platforms: r.platforms,
  figmaUrl: r.figmaUrl ?? undefined, spec: r.spec ?? undefined, thumb: r.thumb ?? undefined, version: r.version, createdBy: r.createdBy ?? undefined, updatedAt: r.updatedAt.toISOString(),
});

export interface NewTemplate {
  name: string;
  description?: string;
  status: "draft" | "published";
  intent: string;
  campaign?: string;
  funnels: string[];
  personas: string[];
  icps: string[];
  geos: string[];
  offers: string[];
  platforms: string[];
  figmaUrl: string;
  spec: TemplateSpec;
  thumb?: string;
  createdBy: string;
}

const slugify = (s: string) => s.toLowerCase().normalize("NFKD").replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 60);

/** Renderer hints derived from the spec, until the editor reads the spec directly. */
export function layoutFromSpec(spec: TemplateSpec): { layout: "left" | "center" | "bottom"; supports: { photo: boolean; product: boolean } } {
  const f = spec.frames[0];
  const h = f?.elements.find((e) => e.role === "headline");
  const layout = !h ? "center" : h.box.y > 0.6 ? "bottom" : h.text?.align === "left" ? "left" : "center";
  return { layout, supports: { photo: !!f?.elements.some((e) => e.role === "image" || e.role === "background-image"), product: !!f?.elements.some((e) => e.role === "product") } };
}

export async function createTemplate(db: Db, input: NewTemplate): Promise<TemplateRow> {
  const base = slugify(`${input.name}`) || "template";
  const taken = new Set((await db.select({ slug: t.templates.slug }).from(t.templates)).map((r) => r.slug));
  let slug = base;
  for (let i = 2; taken.has(slug); i++) slug = `${base}-${i}`;
  const { layout, supports } = layoutFromSpec(input.spec);
  const [row] = await db.insert(t.templates).values({
    slug, name: input.name, description: input.description ?? null, status: input.status, layout, supports, createdBy: input.createdBy,
    intent: input.intent, campaign: input.campaign ?? null, funnels: input.funnels, personas: input.personas, icps: input.icps, geos: input.geos, offers: input.offers, platforms: input.platforms,
    figmaUrl: input.figmaUrl, figmaFileKey: input.spec.source.fileKey, figmaNodeId: input.spec.source.nodeId ?? null, spec: input.spec, thumb: input.thumb ?? null, syncedAt: new Date(),
  }).returning();
  return toTemplateRow(row);
}

export async function setTemplateStatus(db: Db, id: number, status: "draft" | "published"): Promise<boolean> {
  const res = await db.update(t.templates).set({ status, updatedAt: new Date() }).where(eq(t.templates.id, id)).returning({ id: t.templates.id });
  return res.length > 0;
}

/** Only templates made with the creator can be deleted; the starter intents stay. */
export async function deleteTemplate(db: Db, id: number): Promise<boolean> {
  const inUse = await db.select({ id: t.ads.id }).from(t.ads).where(eq(t.ads.templateId, id)).limit(1);
  if (inUse.length) return false;
  const res = await db.delete(t.templates).where(and(eq(t.templates.id, id), isNotNull(t.templates.spec))).returning({ id: t.templates.id });
  return res.length > 0;
}

/** Adds any starter template that is missing (matched by slug); never overwrites designer edits. */
export async function ensureStarterTemplates(db: Db): Promise<number> {
  const res = await db.insert(t.templates).values(STARTER_TEMPLATES.map((s) => ({ ...s, status: "published" as const, createdBy: "Ad Studio" }))).onConflictDoNothing({ target: t.templates.slug }).returning({ id: t.templates.id });
  return res.length;
}
