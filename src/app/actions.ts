"use server";

import { revalidatePath } from "next/cache";
import { after } from "next/server";
import { currentUser, guard } from "@/lib/auth/access";
import { z } from "zod";
import { getDb, invalidatePlatforms } from "@/db";
import { addBenchmark, createBatch, createTemplate, deleteTemplate, setTemplateStatus, getCustomPlatforms, saveCustomPlatforms, deleteBenchmark, importMetricRows, linkExternalAd, listAds, periodFor, saveChecks, saveDummyData, saveGate, saveTaxonomy, setAdStatus, setAssetApproved, updateAdTags, type ImportSummary } from "@/lib/db/repo";
import { planBatch } from "@/lib/batches/plan";
import { artFor, conceptByKey, conceptImagery, designForConcept } from "@/lib/dummy/library";
import { resolveComposition } from "@/lib/composition/defaults";
import { hydrateAssetRefs } from "@/lib/assets/hydrate";
import { removeAsset } from "@/lib/assets/ingest";
import { hasErrors, qaComposition } from "@/lib/composition/qa";
import type { Design } from "@/lib/composition/types";
import { runPerformanceImport, type ImportResult } from "@/lib/db/performance-import";
import { dismissUnmatched, driveFilesForUnmatched, matchUnmatched, matchUnmatchedToDrive, matchUnmatchedToDriveLink, restoreDeletedAd, restoreUnmatched, unmatchedForAd } from "@/lib/db/unmatched";
import { parseCampaignIndex } from "@/lib/import/dam";
import { damSuggestions, detectFileTypes, linkAdToDriveFile, setAdCampaign, linkImportedAds, mapAdToDam, searchDamAds, importCalendar, saveLpSite, importDamAds, importLandingPages, importCampaignIndex, attachDrivePictures, replaceAdCopy } from "@/lib/db/dam";
import { allPlacements, isBuiltin, platformKeys } from "@/lib/specs/platforms";
import { buildPlatform } from "@/lib/specs/custom";
import { AssetError } from "@/lib/assets/validate";
import { extractTemplateFromFigma, thumbnailFor, type ExtractedTemplate } from "@/lib/import/figma";
import { STARTER_TEMPLATES } from "@/lib/templates/intents";
import { validateSpecInput } from "@/lib/templates/validate";
import type { TemplateSpec } from "@/lib/templates/spec";
import { conceptIntent, THEMES } from "@/lib/dummy/concepts";
import { getAsset, getPreset } from "@/lib/imagery/library";

const today = () => new Date().toLocaleDateString("en-CA");

const uniqueBy = <T,>(rows: T[]) => { const seen = new Set<string>(); return rows.filter((r) => { const k = JSON.stringify(r); return !seen.has(k) && !!seen.add(k); }); };

const statusInput = z.object({ name: z.string().min(1), status: z.enum(["draft", "live", "paused", "retired"]) });

/** Deletes an ad from Ad Studio: it is hidden from the gallery and reports, and its Status in the DAM becomes "Deleted" so a Reload doesn't bring it back.
 * Its rows and every number from the original reports stay in the database; they are only left out of what the app shows. */
export async function deleteAdAction(name: unknown): Promise<{ ok: boolean; error?: string; marked?: string[]; notMarked?: string[] }> {
  const me = await guard("contributor", "Deleted an ad", typeof name === "string" ? name : undefined);
  const n = z.string().min(1).parse(name);
  const { eq, sql } = await import("drizzle-orm");
  const t = await import("@/db/schema");
  const db = await getDb();
  const [ad] = await db.select({ id: t.ads.id }).from(t.ads).where(eq(t.ads.name, n));
  if (!ad) return { ok: false, error: "That ad is already gone." };
  await db.update(t.ads).set({ tags: sql`${t.ads.tags} || ${JSON.stringify({ deleted: true, deletedAt: new Date().toISOString(), deletedBy: me.email })}::jsonb` }).where(eq(t.ads.id, ad.id));
  const marked: string[] = [], notMarked: string[] = [];
  try {
    const { listDams } = await import("@/lib/dams/repo");
    const { markDamAdDeleted } = await import("@/lib/google/sheets");
    for (const d of await listDams()) {
      try { const r = await markDamAdDeleted(d.id, n); if (r === "marked") marked.push(d.name); else notMarked.push(d.name); } catch { notMarked.push(d.name); }
    }
  } catch { /* the ad is already hidden; the sheet marking is best effort */ }
  revalidatePath("/", "layout");
  return { ok: true, marked, notMarked };
}

export async function updateAdStatus(input: unknown): Promise<{ ok: boolean }> {
  await guard("contributor", "Update ad status");
  const { name, status } = statusInput.parse(input);
  const ok = await setAdStatus(await getDb(), name, status, today());
  revalidatePath("/gallery");
  revalidatePath("/scorecards");
  return { ok };
}

const checksInput = z.object({
  name: z.string().min(1),
  checks: z.object({
    campaignActive: z.boolean().optional(),
    landingPageClear: z.boolean().optional(),
    ctaMatch: z.boolean().optional(),
    icpMatch: z.boolean().optional(),
  }),
});

/** Has the AI rate the landing page, CTA and ICP criteria for these ads (a few at a time). A person's own answers are never replaced. */
export async function rateAdsAction(names: unknown): Promise<{ ok: boolean; rated: string[]; skipped: string[]; error?: string }> {
  await guard("contributor", "Rated ads with AI");
  const list = z.array(z.string().min(1)).max(8).parse(names);
  const { assessConfigured, rateAd } = await import("@/lib/scorecard/assess-ai");
  if (!assessConfigured()) return { ok: false, rated: [], skipped: list, error: "AI rating needs GOOGLE_GENERATIVE_AI_API_KEY." };
  const { loadWorkspace } = await import("@/lib/db/workspace");
  const { saveAiAssessments } = await import("@/lib/db/repo");
  const ws = await loadWorkspace();
  const rated: string[] = [], skipped: string[] = [];
  for (const name of list) {
    const ad = ws.ads.find((a) => a.name === name);
    if (!ad) { skipped.push(name); continue; }
    try {
      const a = await rateAd(await getDb(), ad);
      if (a) { await saveAiAssessments(await getDb(), name, periodFor(today()), a); rated.push(name); } else skipped.push(name);
    } catch (e) { console.error("rate failed", name, e); skipped.push(name); }
  }
  revalidatePath("/scorecards");
  revalidatePath("/gallery", "layout");
  return { ok: true, rated, skipped };
}

export async function saveManualChecks(input: unknown): Promise<{ ok: boolean }> {
  await guard("contributor", "Save manual checks");
  const { name, checks } = checksInput.parse(input);
  const ok = await saveChecks(await getDb(), name, periodFor(today()), checks);
  revalidatePath("/scorecards");
  return { ok };
}

const rowsInput = z
  .array(
    z.object({
      adName: z.string().min(1),
      day: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
      spend: z.number().min(0),
      impressions: z.number().int().min(0),
      clicks: z.number().int().min(0),
      conversions: z.number().int().min(0),
      externalId: z.string().max(100).optional(),
      videoStarts: z.number().int().min(0).optional(),
      videoCompletions: z.number().int().min(0).optional(),
      conv: z.record(z.string().max(60), z.number().int().min(0)).optional(),
    }),
  )
  .max(50_000);

const linkPlatformInput = z.string().regex(/^[a-z0-9-]{2,24}$/).refine((p) => platformKeys().includes(p) || p === "ttd" || p === "reddit", "Unknown platform");

/** `platform` turns on matching through saved links (the platform's IDs and names), and tags rows with that source. */
export async function importMetrics(input: unknown, platform?: string): Promise<ImportSummary> {
  await guard("contributor", "Import metrics");
  const rows = rowsInput.parse(input);
  const p = platform ? linkPlatformInput.parse(platform) : undefined;
  const res = await importMetricRows(await getDb(), rows, p ?? "csv", p);
  revalidatePath("/scorecards");
  revalidatePath("/performance", "layout");
  return res;
}

const linksInput = z.array(z.object({ key: z.string().min(1).max(200), adName: z.string().min(1) })).min(1).max(500);

/** Saves "this platform ad is that Ad Studio ad". Returns how many were saved; the ad must be on the same platform. */
export async function linkPlatformAds(platform: string, links: unknown): Promise<{ saved: number }> {
  await guard("contributor", "Link platform ads");
  const p = linkPlatformInput.parse(platform);
  const db = await getDb();
  let saved = 0;
  for (const l of linksInput.parse(links)) if (await linkExternalAd(db, p, l.key, l.adName)) saved++;
  return { saved };
}

const tagsInput = z.object({
  name: z.string().min(1),
  tags: z.object({
    persona: z.array(z.string().min(1).max(40)).max(8),
    funnel: z.string().max(40).optional(),
    icp: z.array(z.string().min(1).max(40)).max(8).optional(),
    geo: z.array(z.string().min(1).max(40)).max(8).optional(),
    offer: z.string().max(40).optional(),
  }),
});

export async function saveAdTags(input: unknown): Promise<{ ok: boolean }> {
  await guard("contributor", "Save ad tags");
  const { name, tags } = tagsInput.parse(input);
  const ok = await updateAdTags(await getDb(), name, tags);
  revalidatePath("/gallery");
  revalidatePath(`/gallery/${name}`);
  revalidatePath("/performance", "layout");
  return { ok };
}

const copyInput = z.object({
  headline: z.string().min(1).max(200),
  platformHeadline: z.string().min(1).max(200),
  intro: z.string().max(400),
  cta: z.string().max(40),
  landing: z.string().max(200),
});

const transformInput = z.object({ x: z.number().min(-0.5).max(1.5), y: z.number().min(-0.5).max(1.5), scale: z.number().min(0.04).max(3.1) });
const kindEnum = z.enum(["background", "photo", "product"]);
const imageRef = z.union([
  z.object({ source: z.literal("gallery"), id: z.string().refine((id) => !!getAsset(id), "Unknown approved image") }),
  z.object({ source: z.literal("asset"), id: z.string().uuid(), name: z.string().max(200), naturalW: z.number().int().min(1).max(30000), naturalH: z.number().int().min(1).max(30000), approved: z.boolean(), origin: z.enum(["upload", "drive", "figma"]) }),
  z.object({ source: z.literal("upload"), name: z.string().max(200), naturalW: z.number().int().min(1).max(30000), naturalH: z.number().int().min(1).max(30000) }),
]);
const layerInput = z.object({ visible: z.boolean(), image: imageRef.optional(), preset: z.string().max(40).refine((p) => !!getPreset(p), "Unknown background preset").optional(), bleed: z.boolean().optional(), extend: z.enum(["none", "blur"]).optional() });
const designInput = z.object({
  content: z.object({
    order: z.array(kindEnum).length(3).refine((o) => new Set(o).size === 3, "Layers must be unique"),
    layers: z.object({ background: layerInput, photo: layerInput, product: layerInput }),
    logo: z.enum(["green", "white", "green-900"]).default("green"),
    logoScale: z.number().min(0.8).max(1.25).optional(),
    text: z.object({
      headline: z.string().max(200), headlineScale: z.number().min(0.5).max(1.6), align: z.enum(["left", "center", "right"]), color: z.enum(["auto", "dark", "light"]),
      scrim: z.boolean(), cta: z.string().max(40), ctaOverride: z.record(z.string(), z.boolean()),
    }),
  }),
  textOffsets: z.record(z.string(), z.object({ dx: z.number().min(-1).max(1), dy: z.number().min(-1).max(1) })).optional(),
  transforms: z.record(z.string(), z.object({ background: transformInput.optional(), photo: transformInput.optional(), product: transformInput.optional() })),
});

const batchInput = z.object({
  name: z.string().min(3).max(80),
  month: z.number().int().min(1).max(12),
  year: z.number().int().min(2025).max(2030),
  conceptKeys: z.array(z.string()).min(1).max(30),
  placementKeys: z.array(z.string()).min(1).max(12),
  copy: z.record(z.string(), copyInput).optional(),
  designs: z.record(z.string(), designInput).optional(),
});

export interface BatchResult {
  ok: boolean;
  batchId?: number;
  created: number;
  skipped: string[];
  names: string[];
  error?: string;
}

/** Re-plans on the server (never trusts the client's list), then creates draft ads and a batch record. */
export async function generateBatch(input: unknown): Promise<BatchResult> {
  const me = await guard("contributor", "Generate batch");
  const parsed = batchInput.safeParse(input);
  if (!parsed.success) return { ok: false, created: 0, skipped: [], names: [], error: "Check the batch name, month and selections." };
  const { name, month, year, conceptKeys, placementKeys, copy, designs } = parsed.data;
  const db = await getDb();
  const existing = new Set((await listAds(db)).map((a) => a.name));
  const plan = planBatch({ conceptKeys, placementKeys, month, year, existing });
  if (plan.length === 0) return { ok: false, created: 0, skipped: [], names: [], error: "Nothing to generate for those selections." };

  const concepts = conceptKeys.flatMap((key) => {
    const c = conceptByKey(key);
    if (!c) return [];
    const tags = { persona: c.personas, funnel: c.funnel, icp: c.icp, offer: c.offer };
    return [{ key, campaign: c.campaign, tags, art: artFor(c), copy: copy?.[key] ?? { headline: c.headline, platformHeadline: c.platformHeadline, intro: c.intro, cta: c.cta, landing: c.landing } }];
  });
  const tagsByKey = new Map(concepts.map((c) => [c.key, c.tags]));

  // Compose and check every new ad on the server too, so a batch can't skip the editor's QA.
  const compositions = new Map<string, ReturnType<typeof resolveComposition>>();
  const hydrated = new Map<string, Design>();
  const problems: string[] = [];
  for (const p of plan.filter((x) => !x.exists)) {
    const seed = conceptByKey(p.conceptKey);
    if (!seed) continue;
    const supports = conceptImagery(seed);
    const given = designs?.[p.conceptKey];
    if (given && !hydrated.has(p.conceptKey)) {
      try {
        hydrated.set(p.conceptKey, await hydrateAssetRefs(db, { ...given, supports }));
      } catch (e) {
        return { ok: false, created: 0, skipped: [], names: [], error: e instanceof Error ? e.message : "An image in this design is no longer available." };
      }
    }
    const design: Design = hydrated.get(p.conceptKey) ?? designForConcept(seed, copy?.[p.conceptKey]?.headline);
    const comp = resolveComposition(design, p.width, p.height, p.placement);
    compositions.set(p.name, comp);
    const issues = qaComposition(comp, { placementKey: p.placement, width: p.width, height: p.height, supports, themeBg: THEMES[seed.theme].bg });
    if (hasErrors(issues)) problems.push(`${p.conceptKey} ${p.width}×${p.height}: ${issues.find((i) => i.severity === "error")!.message}`);
  }
  if (problems.length) return { ok: false, created: 0, skipped: [], names: [], error: `Fix these before generating: ${problems.slice(0, 3).join(" ")}${problems.length > 3 ? ` (+${problems.length - 3} more)` : ""}` };

  const res = await createBatch(db, {
    name, createdBy: me.name, placements: placementKeys, concepts,
    ads: plan.filter((p) => tagsByKey.has(p.conceptKey)).map((p) => ({ conceptKey: p.conceptKey, placement: p.placement, platform: p.platform, width: p.width, height: p.height, name: p.name, tags: { ...tagsByKey.get(p.conceptKey)!, geo: ["US"] }, composition: compositions.get(p.name), templateSlug: conceptIntent(p.conceptKey) })),
  });
  revalidatePath("/gallery");
  revalidatePath("/batches");
  revalidatePath("/");
  return { ok: true, batchId: res.batchId, created: res.created, skipped: res.skipped, names: plan.map((p) => p.name) };
}

const gateInput = z.object({ minDays: z.number().int().min(1).max(90), minImpressions: z.number().int().min(100).max(10_000_000) });

export async function saveLearningGate(input: unknown): Promise<{ ok: boolean }> {
  await guard("contributor", "Save learning gate");
  const parsed = gateInput.safeParse(input);
  if (!parsed.success) return { ok: false };
  await saveGate(await getDb(), parsed.data);
  revalidatePath("/", "layout");
  return { ok: true };
}

const list = z.array(z.string().trim().min(1).max(40)).max(30);
const taxonomyInput = z.object({ personas: list, funnels: list, icps: list, geos: list, offers: list });

export async function saveTaxonomySettings(input: unknown): Promise<{ ok: boolean }> {
  await guard("contributor", "Save taxonomy settings");
  const parsed = taxonomyInput.safeParse(input);
  if (!parsed.success) return { ok: false };
  await saveTaxonomy(await getDb(), parsed.data);
  revalidatePath("/", "layout");
  return { ok: true };
}

const benchmarkInput = z.object({
  platform: z.string().min(1).max(40),
  funnel: z.enum(["Awareness", "Consideration", "Intent"]),
  metric: z.enum(["ctr", "cpc", "cvr"]),
  value: z.number().positive().max(100_000),
  tier: z.enum(["primary", "secondary"]),
  source: z.string().trim().min(1).max(80),
});

export async function createBenchmark(input: unknown): Promise<{ ok: boolean; error?: string }> {
  await guard("contributor", "Create benchmark");
  const parsed = benchmarkInput.safeParse(input);
  if (!parsed.success) return { ok: false, error: "Check the values and try again." };
  const b = parsed.data;
  const db = await getDb(); // also refreshes the platform list
  if (!platformKeys().includes(b.platform)) return { ok: false, error: "Unknown platform." };
  await addBenchmark(db, { ...b, direction: b.metric === "cpc" ? "lower" : "higher", asOf: new Date().toLocaleDateString("en-CA") });
  revalidatePath("/", "layout");
  return { ok: true };
}

export async function removeBenchmark(id: unknown): Promise<{ ok: boolean }> {
  await guard("contributor", "Remove benchmark");
  const parsed = z.number().int().positive().safeParse(id);
  if (!parsed.success) return { ok: false };
  const ok = await deleteBenchmark(await getDb(), parsed.data);
  revalidatePath("/", "layout");
  return { ok };
}

const platformInput = z.object({ label: z.string().max(60), color: z.string().max(9), ctaRequired: z.boolean(), placements: z.string().max(2000) });

/** Adds a platform ("vendor") from Settings. It shows up in filters, batches, scorecards and exports straight away. */
export async function addPlatform(input: unknown): Promise<{ ok: true; warnings: string[] } | { ok: false; error: string }> {
  await guard("contributor", "Add platform");
  const parsed = platformInput.safeParse(input);
  if (!parsed.success) return { ok: false, error: "Check the form and try again." };
  const db = await getDb();
  const existing = await getCustomPlatforms(db);
  const sizes = new Map<string, string>();
  for (const p of allPlacements()) for (const s of p.sizes) if (!sizes.has(`${s.w}x${s.h}`)) sizes.set(`${s.w}x${s.h}`, p.label);
  const built = buildPlatform(parsed.data, platformKeys(), sizes);
  if (!built.ok) return built;
  if (existing.length >= 30) return { ok: false, error: "That's the maximum number of added platforms." };
  await saveCustomPlatforms(db, [...existing, built.platform]);
  invalidatePlatforms();
  revalidatePath("/", "layout");
  return { ok: true, warnings: built.warnings };
}

/** Removes an added platform. Refused while ads or benchmarks still use it, so nothing is left pointing at a name that no longer exists. */
export async function removePlatform(key: unknown): Promise<{ ok: boolean; error?: string }> {
  await guard("contributor", "Remove platform");
  const parsed = z.string().min(1).max(40).safeParse(key);
  if (!parsed.success || isBuiltin(parsed.data)) return { ok: false, error: "That platform can't be removed." };
  const db = await getDb();
  const ads = (await listAds(db)).filter((a) => a.platform === parsed.data).length;
  if (ads > 0) return { ok: false, error: `${ads} ad${ads === 1 ? "" : "s"} still use it. Retire or delete those first.` };
  const existing = await getCustomPlatforms(db);
  await saveCustomPlatforms(db, existing.filter((p) => p.key !== parsed.data));
  invalidatePlatforms();
  revalidatePath("/", "layout");
  return { ok: true };
}

const assetId = z.string().uuid();

export async function setAssetApprovedAction(id: unknown, approved: unknown): Promise<{ ok: boolean }> {
  await guard("contributor", "Set asset approved");
  const a = assetId.safeParse(id);
  const b = z.boolean().safeParse(approved);
  if (!a.success || !b.success) return { ok: false };
  const ok = await setAssetApproved(await getDb(), a.data, b.data);
  revalidatePath("/library");
  return { ok };
}

export async function deleteAssetAction(id: unknown): Promise<{ ok: boolean }> {
  await guard("contributor", "Delete asset");
  const a = assetId.safeParse(id);
  if (!a.success) return { ok: false };
  const ok = await removeAsset(await getDb(), a.data);
  revalidatePath("/library");
  return { ok };
}

// ---- Template creator ----

/** Step 1: read the Figma link and describe it as a template spec. */
export async function previewTemplate(url: unknown): Promise<{ ok: true; data: ExtractedTemplate } | { ok: false; error: string }> {
  const parsed = z.string().trim().min(1).max(600).safeParse(url);
  if (!parsed.success) return { ok: false, error: "Paste a link to the Figma frame, section or page." };
  try {
    return { ok: true, data: await extractTemplateFromFigma(parsed.data) };
  } catch (e) {
    return { ok: false, error: e instanceof AssetError ? e.message : "Couldn't read that Figma link. Try again in a moment." };
  }
}

const tagList = z.array(z.string().trim().min(1).max(40)).max(30);
const templateInput = z.object({
  name: z.string().trim().min(2).max(80),
  description: z.string().trim().max(400).optional(),
  status: z.enum(["draft", "published"]),
  intent: z.string().refine((v) => STARTER_TEMPLATES.some((t) => t.slug === v), "Pick a creative intent."),
  campaign: z.string().trim().max(80).optional(),
  funnels: tagList, personas: tagList, icps: tagList, geos: tagList, offers: tagList, platforms: tagList,
  figmaUrl: z.string().trim().min(1).max(600),
  spec: z.unknown(),
});

/** Step 3: save the confirmed template. A published template can't have blocking errors; save it as a draft instead. */
export async function publishTemplate(input: unknown): Promise<{ ok: true; id: number } | { ok: false; error: string }> {
  await guard("contributor", "Publish template");
  const parsed = templateInput.safeParse(input);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "Check the form and try again." };
  const spec = validateSpecInput(parsed.data.spec);
  if (!spec.ok) return { ok: false, error: spec.error };
  const errors = spec.spec.frames.flatMap((f) => f.issues.filter((i) => i.severity === "error"));
  if (parsed.data.status === "published" && errors.length) return { ok: false, error: `Fix ${errors.length} error${errors.length === 1 ? "" : "s"} in the specs, or save it as a draft.` };
  const db = await getDb();
  const first = spec.spec.frames[0];
  const thumb = first ? await thumbnailFor(spec.spec.source.fileKey, first.nodeId, first.width, first.height) : undefined;
  const row = await createTemplate(db, { ...parsed.data, spec: spec.spec as TemplateSpec, thumb, createdBy: (await currentUser())?.name ?? "Unknown" });
  revalidatePath("/settings/templates");
  revalidatePath("/", "layout");
  return { ok: true, id: row.id };
}

export async function changeTemplateStatus(id: unknown, status: unknown): Promise<{ ok: boolean }> {
  await guard("contributor", "Change template status");
  const a = z.number().int().positive().safeParse(id);
  const b = z.enum(["draft", "published"]).safeParse(status);
  if (!a.success || !b.success) return { ok: false };
  const ok = await setTemplateStatus(await getDb(), a.data, b.data);
  revalidatePath("/settings/templates");
  return { ok };
}

export async function removeTemplate(id: unknown): Promise<{ ok: boolean; error?: string }> {
  await guard("contributor", "Remove template");
  const a = z.number().int().positive().safeParse(id);
  if (!a.success) return { ok: false };
  const ok = await deleteTemplate(await getDb(), a.data);
  revalidatePath("/settings/templates");
  return ok ? { ok } : { ok, error: "Starter templates and templates already used by ads can't be deleted. Save it as a draft instead." };
}

const sourceAdInput = z.array(z.object({
  key: z.string().min(1).max(200), name: z.string().min(1).max(300), externalId: z.string().max(100).optional(),
  adSet: z.string().max(300).optional(), campaign: z.string().max(300).optional(), objective: z.string().max(100).optional(),
  kind: z.string().max(100).optional(), status: z.string().max(40).optional(),
  firstDay: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(), lastDay: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  impressions: z.number().min(0),
})).max(5000);
const decisionsInput = z.object({ pick: z.record(z.string(), z.string().max(300)).optional(), addMissing: z.boolean().optional() }).optional();
const importMeta = z.object({
  kind: z.enum(["performance", "conversions"]).default("performance"),
  period: z.enum(["daily", "weekly", "monthly", "quarterly"]).optional(),
  asOf: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  typed: z.boolean().optional(),
  batchId: z.string().min(8).max(64).optional(),
  fileName: z.string().max(300).optional(),
}).default({ kind: "performance" });

/**
 * Imports a platform export in one step: matches or creates the ads it names, then saves their daily numbers.
 * Returns the questions instead when something is ambiguous or stored numbers disagree; call again with `decisions`.
 */
export async function importPerformance(input: { platform: string; rows: unknown; ads: unknown; decisions?: unknown; meta?: unknown }): Promise<ImportResult> {
  await guard("contributor", "Import performance");
  const platform = linkPlatformInput.parse(input.platform);
  const res = await runPerformanceImport(await getDb(), { platform, rows: rowsInput.parse(input.rows), ads: sourceAdInput.parse(input.ads), decisions: decisionsInput.parse(input.decisions), ...importMeta.parse(input.meta) });
  if (res.status === "done") { await linkImportedAds(await getDb()); revalidatePath("/", "layout"); }
  return res;
}

/** Matches an ad from the unmatched queue to an Ad Studio ad by hand and brings its numbers in. */
export async function matchUnmatchedAction(id: unknown, adName: unknown): Promise<{ ok: true; days: number } | { ok: false; error: string }> {
  await guard("contributor", "Matched an unplaced ad");
  const res = await matchUnmatched(await getDb(), z.number().int().parse(id), z.string().min(1).parse(adName));
  if (res.ok) { await linkImportedAds(await getDb()); revalidatePath("/", "layout"); }
  return res;
}

/** Files in Google Drive that could be an unmatched ad's creative. */
export async function driveFilesForUnmatchedAction(id: unknown, query?: unknown) {
  await guard("contributor", "Searched Drive for an unplaced ad");
  return driveFilesForUnmatched(await getDb(), z.number().int().parse(id), typeof query === "string" ? query.slice(0, 80) : undefined);
}

/** Makes the missing Ad Studio ad from a Drive file and matches an unmatched ad's numbers to it. */
export async function matchUnmatchedToDriveAction(id: unknown, fileId: unknown) {
  await guard("contributor", "Matched an unplaced ad to a Drive file");
  const res = await matchUnmatchedToDrive(await getDb(), z.number().int().parse(id), z.string().min(5).max(200).parse(fileId));
  if (res.ok) { await linkImportedAds(await getDb()); revalidatePath("/", "layout"); }
  return res;
}

/** The same, from a Drive link someone already has. */
export async function matchUnmatchedToDriveLinkAction(id: unknown, link: unknown) {
  await guard("contributor", "Matched an unplaced ad to a Drive link");
  const res = await matchUnmatchedToDriveLink(await getDb(), z.number().int().parse(id), z.string().min(5).max(500).parse(link));
  if (res.ok) { await linkImportedAds(await getDb()); revalidatePath("/", "layout"); }
  return res;
}

/** Unplaced report ads that could be this ad's missing data. */
export async function unmatchedForAdAction(adName: unknown) {
  await guard("contributor", "Looked for missing data");
  return unmatchedForAd(await getDb(), z.string().min(1).parse(adName));
}

const reportInput = z.object({ from: z.string().optional(), to: z.string().optional(), media: z.string().optional(), platform: z.string().optional(), funnel: z.string().optional() });

/** Builds the report for a selection as a Google Slides presentation in Drive and shares it with the person who asked. */
export async function exportReportToSlidesAction(input: unknown): Promise<{ ok: true; url: string } | { ok: false; error: string }> {
  const me = await guard("contributor", "Exported a report to Google Slides");
  const sel = reportInput.parse(input);
  try {
    const { loadWorkspace } = await import("@/lib/db/workspace");
    const { reportFor } = await import("@/lib/report/select");
    const built = await reportFor(await loadWorkspace(), sel);
    if (!built) return { ok: false, error: "Pick a valid date range first." };
    const { buildReportDeck, deckName } = await import("@/lib/report/slides");
    const { createSlidesFromPptx } = await import("@/lib/report/drive-slides");
    const deck = await buildReportDeck(built.report, built.scope, (await loadWorkspace()).asOf);
    const buffer = (await deck.write({ outputType: "nodebuffer" })) as Buffer;
    const file = await createSlidesFromPptx(buffer, deckName(built.report), me.email);
    return { ok: true, url: file.url };
  } catch (e) {
    const status = (e as { response?: { status?: number } })?.response?.status;
    if (status === 403 || status === 401) return { ok: false, error: "Google Drive wouldn't let Ad Studio create the file. Check the Drive connection in Settings, or use Download .pptx." };
    if (e instanceof Error && /isn't connected/i.test(e.message)) return { ok: false, error: e.message };
    return { ok: false, error: "The slides couldn't be created. Try again, or use Download .pptx." };
  }
}

/** Puts a dismissed report ad back in the queue. */
export async function restoreUnmatchedAction(id: unknown): Promise<void> {
  await guard("contributor", "Restored a dismissed ad");
  await restoreUnmatched(await getDb(), z.number().int().parse(id));
  revalidatePath("/", "layout");
}

/** Brings a deleted ad back. */
export async function restoreDeletedAdAction(name: unknown): Promise<{ ok: boolean }> {
  await guard("contributor", "Restored a deleted ad", typeof name === "string" ? name : undefined);
  await restoreDeletedAd(await getDb(), z.string().min(1).parse(name));
  revalidatePath("/", "layout");
  return { ok: true };
}

/** Removes an ad from the unmatched queue without importing its numbers. */
export async function dismissUnmatchedAction(id: unknown): Promise<void> {
  await guard("contributor", "Dismissed an unplaced ad");
  await dismissUnmatched(await getDb(), z.number().int().parse(id));
  revalidatePath("/", "layout");
}

/** Shows or hides the demo ads and numbers for everyone. Admins only. */
export async function setDummyData(on: boolean): Promise<void> {
  await guard("admin", on ? "Turned dummy data on" : "Turned dummy data off");
  await saveDummyData(await getDb(), z.boolean().parse(on));
  revalidatePath("/", "layout");
}

// ---- DAM sheet import ----
const slide = z.object({ n: z.number(), fileId: z.string().optional(), url: z.string().optional(), label: z.string().max(40).optional() });
const damAdInput = z.array(z.object({
  name: z.string().min(1), conceptKey: z.string().min(1), platform: z.string().min(1), width: z.number().int().positive(), height: z.number().int().positive(),
  adType: z.string(), stage: z.string().optional(), geo: z.string().optional(), status: z.enum(["draft", "live", "paused", "retired"]),
  launchedAt: z.string().optional(), pausedAt: z.string().optional(), campaign: z.string().optional(), contentTag: z.string().optional(),
  fileUrl: z.string().optional(), srtUrl: z.string().optional(), driveFileId: z.string().optional(), slides: z.array(slide).optional(),
  tags: z.object({ persona: z.array(z.string()), funnel: z.string().optional(), icp: z.array(z.string()).optional(), geo: z.array(z.string()).optional(), ssScs: z.string().optional(), source: z.string() }),
})).max(1000);
const damLandingInput = z.array(z.object({ url: z.string().url(), geo: z.string().optional(), funnel: z.string().optional(), tier: z.string().optional(), intent: z.string().optional(), goal: z.string().optional(), platform: z.string().optional(), status: z.string() })).max(5000);
const damPlanInput = z.array(z.object({
  year: z.string(), launch: z.string().optional(), campaign: z.string(), channel: z.string().optional(), platform: z.string().optional(), funnel: z.string().optional(), format: z.string().optional(),
  ssScs: z.string().optional(), icp: z.string().optional(), geo: z.string().optional(), vendor: z.string().optional(), notes: z.string().optional(), variants: z.number().optional(), totalAds: z.number().optional(), status: z.string().optional(),
})).max(5000);

export async function importDamAdsAction(ads: unknown) {
  await guard("contributor", "Import dam ads");
  const db = await getDb();
  const res = await importDamAds(db, damAdInput.parse(ads));
  await linkImportedAds(db);
  revalidatePath("/", "layout");
  return res;
}
export async function importLandingPagesAction(pages: unknown) {
  await guard("contributor", "Import landing pages");
  const res = await importLandingPages(await getDb(), damLandingInput.parse(pages));
  revalidatePath("/", "layout");
  return res;
}
const lpSiteInput = z.object({
  metric: z.enum(["views", "forms", "signups"]), from: z.string().regex(/^\d{4}-\d{2}-\d{2}$/), to: z.string().regex(/^\d{4}-\d{2}-\d{2}$/), first: z.boolean(),
  rows: z.array(z.object({ path: z.string().min(1).max(500), day: z.string().regex(/^\d{4}-\d{2}-\d{2}$/), value: z.number().int().min(0) })).max(12000),
});
/** One batch of an Amplitude export's rows; the first batch clears the days the file covers. */
export async function importLpSiteAction(input: unknown) {
  await guard("contributor", "Import lp site");
  const i = lpSiteInput.parse(input);
  const res = await saveLpSite(await getDb(), i.metric, i.from, i.to, i.rows, i.first);
  revalidatePath("/", "layout");
  return res;
}
export async function importCalendarAction(plans: unknown) {
  await guard("contributor", "Import calendar");
  const res = await importCalendar(await getDb(), damPlanInput.parse(plans));
  revalidatePath("/", "layout");
  return res;
}

const damIndexInput = z.array(z.object({
  campaign: z.string().min(1).max(200), ssScs: z.string().max(40).optional(), geo: z.string().max(80).optional(), month: z.string().max(20).optional(), year: z.string().max(10).optional(),
  funnel: z.string().max(80).optional(), abTest: z.string().max(200).optional(), icp: z.string().max(120).optional(), platforms: z.string().max(200).optional(), format: z.string().max(120).optional(), placement: z.string().max(200).optional(),
  adNames: z.array(z.string().min(1).max(200)).min(1).max(300),
})).max(2000);
export async function importCampaignIndexAction(rows: unknown) {
  await guard("contributor", "Import campaign index");
  const res = await importCampaignIndex(await getDb(), damIndexInput.parse(rows));
  revalidatePath("/", "layout");
  return { ...res, adsMissing: res.adsMissing.slice(0, 20) };
}

/** DAM ads a report-created ad could be, closest first. */
export async function damSuggestionsAction(adName: unknown) {
  return damSuggestions(await getDb(), z.string().min(1).max(300).parse(adName));
}
export async function searchDamAdsAction(q: unknown) {
  return searchDamAds(await getDb(), z.string().max(100).parse(q));
}
/** Maps a report-created ad to the DAM ad the user chose; its file and campaign come across. */
export async function mapAdToDamAction(adName: unknown, damName: unknown) {
  await guard("contributor", "Map ad to dam");
  const ok = await mapAdToDam(await getDb(), z.string().min(1).max(300).parse(adName), z.string().min(1).max(300).parse(damName));
  if (ok) revalidatePath("/", "layout");
  return { ok };
}

/** Links a report-created ad to a pasted Google Drive file link. Returns an error message, or null when it worked. */
export async function linkAdToDriveAction(adName: unknown, link: unknown) {
  await guard("contributor", "Link ad to drive");
  const error = await linkAdToDriveFile(await getDb(), z.string().min(1).max(300).parse(adName), z.string().max(500).parse(link));
  if (!error) revalidatePath("/", "layout");
  return { error };
}

export async function setAdCampaignAction(adName: unknown, campaign: unknown) {
  await guard("contributor", "Set ad campaign");
  const error = await setAdCampaign(await getDb(), z.string().min(1).max(300).parse(adName), z.string().min(1).max(300).parse(campaign));
  if (!error) revalidatePath("/", "layout");
  return { error };
}

/** One slice of "read each linked file's real type from Drive"; the page calls it again until `remaining` is 0. */
export async function detectFileTypesAction() {
  await guard("contributor", "Detect file types");
  try {
    const { fileMimeTypes } = await import("@/lib/import/drive");
    const res = await detectFileTypes(await getDb(), fileMimeTypes, 200);
    if (res.checked) revalidatePath("/", "layout");
    return { ok: true as const, ...res };
  } catch {
    return { ok: false as const, checked: 0, remaining: 0 };
  }
}

/** One slice of "read the words in every ad" (picture text, plus audio and video transcripts); the page calls it again until `remaining` is 0. */
export async function indexAdTextAction(checkChanged = false) {
  await guard("contributor", "Index ad text");
  try {
    const { warmAdText, pendingIndex, lastRead } = await import("@/lib/ads/ad-text");
    const { unflagChanged } = await import("@/lib/ads/ad-text");
    const { warmTranscripts, lastTranscript } = await import("@/lib/ads/transcript");
    if (checkChanged) await unflagChanged();
    // Pictures first, then speech only when no picture is left: both together, plus the OCR workers, ran the function out of memory.
    const a = await warmAdText(6);
    const b = a === 0 ? await warmTranscripts(1) : 0;
    const remaining = await pendingIndex();
    if (a + b) revalidatePath("/", "layout");
    const read = lastRead();
    return { ok: true as const, done: a + b, remaining, ...read, error: read.error ?? lastTranscript.error };
  } catch (e) {
    return { ok: false as const, done: 0, remaining: 0, error: (e instanceof Error ? e.message : String(e)).slice(0, 160), sample: undefined, quota: undefined };
  }
}

/** One slice of "find the pictures in Drive"; the page calls it again with `nextAfter` until `done`. */
export async function findDrivePicturesAction(afterId: number) {
  await guard("contributor", "Find drive pictures");
  const { findCreativeFiles } = await import("@/lib/import/drive");
  try {
    const res = await attachDrivePictures(await getDb(), findCreativeFiles, z.number().int().min(0).parse(afterId));
    if (res.found) revalidatePath("/", "layout");
    return { ok: true as const, ...res };
  } catch (e) {
    return { ok: false as const, error: (e as { status?: number }).status === 503 ? "Connect Google Drive under Settings first." : "Drive didn't respond. Try again in a moment." };
  }
}

/** Reads the DAM sheet through Google (no CSVs): ads with their Drive files, and the Campaign Index. */
export async function syncDamSheetAction() {
  await guard("contributor", "Sync dam sheet");
  after(() => import("@/lib/ads/transcript").then((m) => m.warmTranscripts(1)).catch(() => {}));
  try {
    const { readDamSheet } = await import("@/lib/google/sheets");
    const { listDams } = await import("@/lib/dams/repo");
    const dams = await listDams();
    if (!dams.length) return { ok: false as const, error: "No DAM is connected. Add one under Settings → Data sources." };
    // Every connected DAM, in order; an ad name found in more than one keeps the first.
    const sheets = [];
    for (const d of dams) sheets.push(await readDamSheet(d.id));
    const seen = new Set<string>();
    const sheet = {
      ads: sheets.flatMap((x) => x.ads).filter((a) => !seen.has(a.name) && !!seen.add(a.name)),
      skipped: sheets.flatMap((x) => x.skipped),
      // Near-identical DAMs repeat the same rows; keep one of each.
      index: uniqueBy(sheets.flatMap((x) => x.index)), copy: uniqueBy(sheets.flatMap((x) => x.copy)),
    };
    const db = await getDb();
    let created = 0, updated = 0, pictures = 0;
    for (let i = 0; i < sheet.ads.length; i += 700) {
      const r = await importDamAds(db, sheet.ads.slice(i, i + 700));
      created += r.created; updated += r.updated; pictures += r.withThumbnail;
    }
    await linkImportedAds(db);
    const idx = await importCampaignIndex(db, parseCampaignIndex(sheet.index).rows);
    const copyRows = sheet.copy.length ? await replaceAdCopy(db, sheet.copy) : 0;
    revalidatePath("/", "layout");
    return { ok: true as const, copyRows, created, updated, pictures, skipped: sheet.skipped.length, campaigns: idx.saved, adsMissing: idx.adsMissing.length };
  } catch (e) {
    const status = (e as { status?: number }).status;
    return { ok: false as const, error: status === 503 ? "Connect Google Drive under Settings first." : e instanceof Error && "status" in e && status && status < 500 ? e.message : "Couldn't read the sheet. Try again in a moment." };
  }
}

/** Saves the Drive folder of non-ad video content (blank clears it) and lists its videos; with no input, refreshes the saved folder. */
export async function syncVideoFolderAction(input?: string) {
  await guard("contributor", "Sync video folder");
  try {
    const { parseDriveId, listVideoFolder } = await import("@/lib/import/drive");
    const { getVideoLibrary, saveVideoLibrary, clearVideoLibrary } = await import("@/lib/db/videos");
    const db = await getDb();
    if (input !== undefined && !input.trim()) {
      await clearVideoLibrary(db);
      revalidatePath("/", "layout");
      return { ok: true as const, cleared: true as const };
    }
    const folderId = input !== undefined ? parseDriveId(input) : (await getVideoLibrary(db))?.folderId;
    if (!folderId) return { ok: false as const, error: input !== undefined ? "That doesn't look like a Drive folder link." : "Add a folder first." };
    const r = await listVideoFolder(folderId);
    await saveVideoLibrary(db, { folderId, folderName: r.name, files: r.files, truncated: r.truncated, syncedAt: new Date().toISOString() });
    revalidatePath("/", "layout");
    return { ok: true as const, cleared: false as const, name: r.name, count: r.files.length, truncated: r.truncated };
  } catch (e) {
    const status = (e as { status?: number }).status;
    return { ok: false as const, error: status === 503 ? "Connect Google Drive under Settings → Data sources first." : e instanceof Error && status && status < 500 ? e.message : "Couldn't read the folder. Try again in a moment." };
  }
}

/** Adds ads from the Asset management form: the same path as a sheet row, so names, tags and pictures work identically. */
export async function createAssetsAction(fields: import("@/lib/assets/naming").AssetFields, files: import("@/lib/assets/naming").AssetFile[]) {
  await guard("contributor", "Create assets");
  after(() => import("@/lib/ads/transcript").then((m) => m.warmTranscripts(1)).catch(() => {}));
  try {
    const { checkFields, checkFile, fileName, adName } = await import("@/lib/assets/naming");
    const { parseDriveId } = await import("@/lib/import/drive");
    const { parseAdRepository } = await import("@/lib/import/dam");
    const problems = checkFields(fields);
    if (!files.length) problems.push("Add at least one file.");
    files.forEach((f, i) => { for (const p of checkFile(fields, f)) problems.push(`File ${i + 1}: ${p}`); });
    const ids = files.map((f) => parseDriveId(f.link));
    ids.forEach((id, i) => { if (files[i].link.trim() && !id) problems.push(`File ${i + 1}: that isn't a Drive link.`); });
    const names = files.map((f) => fileName(fields, f));
    names.forEach((n, i) => { if (names.indexOf(n) !== i) problems.push(`File ${i + 1}: the same name as an earlier row (${n}).`); });
    if (problems.length) return { ok: false as const, errors: problems };

    const db = await getDb();
    const adNames = [...new Set(files.map((f) => `${adName(fields)}_${f.size.trim().toLowerCase()}`))];
    if (adNames.length) {
      const { inArray } = await import("drizzle-orm");
      const { ads } = await import("@/db/schema");
      const taken = await db.select({ n: ads.name }).from(ads).where(inArray(ads.name, adNames));
      if (taken.length) return { ok: false as const, errors: taken.map((t) => `${t.n} already exists.`) };
    }
    const rows = files.map((f, i) => ({
      "SS/SCS": fields.ssScs, ICP: fields.icp, Geo: fields.geo, Platform: fields.platform, Funnel: fields.funnel, Format: fields.format,
      "Content Tag": fields.contentTag.trim(), CreativeName: fields.creativeName.trim(), "Slide # (Carousel Only)": f.slide ?? "", Month: fields.month, Year: fields.year, "Date Launched": fields.day && /^\d{2}$/.test(fields.day) ? `${fields.year}-${fields.month}-${fields.day}` : "",
      Size: f.size.trim().toLowerCase(), "File Name": names[i], "Ad Name": adName(fields), "Link to SRT": f.srtLink?.trim() ?? "", "Campaign Name": fields.campaign.trim(), Status: fields.status,
    }));
    const links = new Map(names.map((n, i) => [n.toLowerCase(), ids[i]!] as const));
    const parsed = parseAdRepository(rows, links);
    if (!parsed.ads.length) return { ok: false as const, errors: parsed.skipped.map((s) => `${s.name}: ${s.reason}`) };
    const r = await importDamAds(db, parsed.ads);
    revalidatePath("/", "layout");
    let sheetError: string | undefined;
    try {
      const { appendDamRows } = await import("@/lib/google/sheets");
      const { writeTarget } = await import("@/lib/dams/repo");
      const target = await writeTarget();
      if (!target) throw new Error("No DAM is connected to add rows to. Add one under Settings → Data sources.");
      await appendDamRows(files.map((f) => ({
        ssScs: fields.ssScs, icp: fields.icp, geo: fields.geo, platform: fields.platform, funnel: fields.funnel, format: fields.format,
        contentTag: fields.contentTag.trim(), creativeName: fields.creativeName.trim(), slide: f.slide ?? "", month: fields.month, year: fields.year,
        size: f.size.trim().toLowerCase(), link: f.link.trim(), srtLink: f.srtLink?.trim() ?? "", campaign: fields.campaign.trim(), status: fields.status,
      })), target.id);
    } catch (e) {
      console.error(e);
      sheetError = e instanceof Error ? e.message : "Couldn't add the rows to the DAM sheet.";
    }
    return { ok: true as const, created: r.created, names: parsed.ads.map((a) => a.name), sheetError };
  } catch {
    return { ok: false as const, errors: ["Couldn't save those. Try again in a moment."] };
  }
}

// ---- Upload to Drive ----
export interface UploadPlan { index: number; name: string; url: string; path: string[]; missed: string[] }

/** Where this form's files will land in Drive, for the preview under the file list. */
export async function previewRouteAction(fields: Pick<import("@/lib/assets/naming").AssetFields, "ssScs" | "icp" | "platform" | "funnel">): Promise<{ ok: true; path: string[]; missed: string[] } | { ok: false; error: string }> {
  await guard("contributor", "Preview Drive folder");
  try {
    const [{ routeFolder }, { getRoots }, { listSubfolders }] = await Promise.all([import("@/lib/assets/drive-route"), import("@/lib/assets/drive-roots"), import("@/lib/import/drive")]);
    const r = await routeFolder(fields, await getRoots(), listSubfolders);
    return { ok: true, path: r.path, missed: r.missed };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : "Couldn't look up the Drive folder." };
  }
}

/**
 * Checks a batch and opens one Drive upload per file, in the folder the routing rules pick. The browser then sends
 * each file straight to Drive. Nothing is created in Ad Studio until the files are there.
 */
export async function prepareUploadsAction(fields: import("@/lib/assets/naming").AssetFields, items: { size: string; slide?: string; mimeType: string; bytes: number; ext: string }[]): Promise<{ ok: true; plans: UploadPlan[] } | { ok: false; errors: string[] }> {
  await guard("contributor", "Upload assets to Drive");
  try {
    const { checkFields, fileName, adName, SIZE, isCarousel } = await import("@/lib/assets/naming");
    const problems = checkFields(fields);
    if (!items.length) problems.push("Add at least one file.");
    items.forEach((it, i) => {
      if (!SIZE.test(it.size.trim().toLowerCase())) problems.push(`File ${i + 1}: set its size in pixels like 1200x628.`);
      if (isCarousel(fields.format) && !it.slide) problems.push(`File ${i + 1}: pick the slide.`);
      if (it.bytes > 2e9) problems.push(`File ${i + 1} is over 2 GB.`);
    });
    const names = items.map((it) => fileName(fields, it));
    names.forEach((n, i) => { if (names.indexOf(n) !== i) problems.push(`File ${i + 1}: the same name as an earlier file (${n}).`); });
    if (problems.length) return { ok: false, errors: problems };

    const db = await getDb();
    const { inArray } = await import("drizzle-orm");
    const { ads } = await import("@/db/schema");
    const adNames = [...new Set(items.map((it) => `${adName(fields)}_${it.size.trim().toLowerCase()}`))];
    const taken = await db.select({ n: ads.name }).from(ads).where(inArray(ads.name, adNames));
    if (taken.length) return { ok: false, errors: taken.map((x) => `${x.n} already exists.`) };

    const [{ routeFolder }, { getRoots }, { listSubfolders, startUpload }, { headers }] = await Promise.all([import("@/lib/assets/drive-route"), import("@/lib/assets/drive-roots"), import("@/lib/import/drive"), import("next/headers")]);
    const route = await routeFolder(fields, await getRoots(), listSubfolders);
    const h = await headers();
    const host = h.get("x-forwarded-host") ?? h.get("host") ?? "localhost:3000";
    const origin = `${h.get("x-forwarded-proto") ?? (host.startsWith("localhost") ? "http" : "https")}://${host}`;
    const plans: UploadPlan[] = [];
    for (let i = 0; i < items.length; i++) {
      const name = `${names[i]}.${items[i].ext.replace(/[^a-z0-9]/gi, "").toLowerCase() || "bin"}`;
      const url = await startUpload({ name, parentId: route.folderId, mimeType: items[i].mimeType || "application/octet-stream", bytes: items[i].bytes, origin });
      plans.push({ index: i, name, url, path: route.path, missed: route.missed });
    }
    return { ok: true, plans };
  } catch (e) {
    return { ok: false, errors: [e instanceof Error ? e.message : "Couldn't start the Drive upload."] };
  }
}

/** Files in a Drive folder, so a whole folder can be added at once. */
export async function listDriveFolderAction(link: unknown) {
  await guard("contributor", "List a Drive folder");
  try {
    const { parseDriveId, listFolderFiles } = await import("@/lib/import/drive");
    const id = parseDriveId(typeof link === "string" ? link : "");
    if (!id) return { ok: false as const, error: "That isn't a Drive folder link." };
    const r = await listFolderFiles(id);
    return { ok: true as const, name: r.name, items: r.items };
  } catch (e) {
    return { ok: false as const, error: e instanceof Error ? e.message : "Couldn't open that folder." };
  }
}

export async function saveUploadRootsAction(input: { SS?: string; SCS?: string }) {
  await guard("admin", "Set Drive upload folders");
  const { parseDriveId } = await import("@/lib/import/drive");
  const out: { SS?: string; SCS?: string } = {};
  for (const k of ["SS", "SCS"] as const) {
    const v = (input[k] ?? "").trim();
    if (!v) continue;
    const id = parseDriveId(v);
    if (!id) return { ok: false as const, error: `${k} isn't a Drive folder link.` };
    out[k] = id;
  }
  await (await import("@/lib/assets/drive-roots")).saveRoots(out);
  revalidatePath("/settings");
  return { ok: true as const };
}

// ---- Import log ----
export async function previewImportDeleteAction(id: unknown) {
  return (await import("@/lib/db/import-log")).previewImportDelete(await getDb(), z.number().int().positive().parse(id));
}

/** Deletes the data an upload put in place, and its log entries. */
export async function deleteImportAction(id: unknown) {
  await guard("contributor", "Delete import");
  const res = await (await import("@/lib/db/import-log")).deleteImportData(await getDb(), z.number().int().positive().parse(id));
  revalidatePath("/", "layout");
  return res;
}
