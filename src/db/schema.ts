import { sql } from "drizzle-orm";
import { bigint, boolean, date, integer, jsonb, pgEnum, pgTable, primaryKey, real, serial, text, timestamp, uniqueIndex } from "drizzle-orm/pg-core";

export const adStatus = pgEnum("ad_status", ["draft", "live", "paused", "retired"]);

export const concepts = pgTable("concepts", {
  id: serial("id").primaryKey(),
  conceptKey: text("concept_key").notNull().unique(),
  campaign: text("campaign"),
  figmaFileKey: text("figma_file_key"),
  tags: jsonb("tags").$type<{ persona?: string[]; funnel?: string; icp?: string[]; geo?: string[]; [k: string]: unknown }>().default({}),
  copy: jsonb("copy").$type<import("@/lib/ads/types").AdCopy>(),
  art: jsonb("art").$type<import("@/lib/ads/types").AdArtSpec>(),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

// Templates are named for creative intent (Lifestyle impact, Product in use...). A concept supplies the
// campaign copy and imagery; the template supplies the layout and style.
export const templates = pgTable("templates", {
  id: serial("id").primaryKey(),
  slug: text("slug").notNull().unique(),
  name: text("name").notNull(),
  description: text("description"),
  status: text("status").$type<"draft" | "published">().default("published").notNull(),
  layout: text("layout").$type<"left" | "center" | "bottom">().notNull(),
  supports: jsonb("supports").$type<{ photo: boolean; product: boolean }>().notNull(),
  createdBy: text("created_by"),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  // Added by the template creator. Starter templates leave these empty.
  intent: text("intent"),
  campaign: text("campaign"),
  funnels: jsonb("funnels").$type<string[]>().default([]).notNull(),
  personas: jsonb("personas").$type<string[]>().default([]).notNull(),
  icps: jsonb("icps").$type<string[]>().default([]).notNull(),
  geos: jsonb("geos").$type<string[]>().default([]).notNull(),
  offers: jsonb("offers").$type<string[]>().default([]).notNull(),
  platforms: jsonb("platforms").$type<string[]>().default([]).notNull(),
  figmaUrl: text("figma_url"),
  figmaFileKey: text("figma_file_key"),
  figmaNodeId: text("figma_node_id"),
  /** The confirmed TemplateSpec (see lib/templates/spec.ts). */
  spec: jsonb("spec").$type<import("@/lib/templates/spec").TemplateSpec>(),
  /** Small PNG of the first frame as a data URL; Figma's own export links expire. */
  thumb: text("thumb"),
  version: integer("version").default(1).notNull(),
  syncedAt: timestamp("synced_at"),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
});

// One Figma frame = one size of a concept.
export const creatives = pgTable(
  "creatives",
  {
    id: serial("id").primaryKey(),
    conceptId: integer("concept_id").references(() => concepts.id).notNull(),
    figmaNodeId: text("figma_node_id").notNull(),
    width: integer("width").notNull(),
    height: integer("height").notNull(),
    imageUrl: text("image_url"),
    syncedAt: timestamp("synced_at"),
  },
  (t) => [uniqueIndex("creatives_concept_size").on(t.conceptId, t.width, t.height)],
);

export const copyDecks = pgTable("copy_decks", {
  id: serial("id").primaryKey(),
  name: text("name").notNull(),
  sheetId: text("sheet_id").notNull(),
  tab: text("tab").notNull(),
  columnMap: jsonb("column_map").$type<Record<string, string>>().notNull(),
  syncedAt: timestamp("synced_at"),
});

export const copyRows = pgTable("copy_rows", {
  id: serial("id").primaryKey(),
  deckId: integer("deck_id").references(() => copyDecks.id).notNull(),
  conceptId: integer("concept_id").references(() => concepts.id),
  adNameBase: text("ad_name_base").notNull(),
  fields: jsonb("fields").$type<Record<string, string>>().notNull(),
});

// A launched creative on a platform; `name` is `{ConceptKey}{MMYYYY}_{W}x{H}` and joins to metrics.
export const ads = pgTable("ads", {
  id: serial("id").primaryKey(),
  creativeId: integer("creative_id").references(() => creatives.id).notNull(),
  copyRowId: integer("copy_row_id").references(() => copyRows.id),
  name: text("name").notNull().unique(),
  platform: text("platform").notNull(),
  placement: text("placement").notNull(),
  // Creative Score dimensions. adType: Static | Carousel | Display | Native | InMail | Video | CTV | ...
  // stage: Awareness | Interest | Conversion | Re-engage. geo is the ad's primary geo (null = all/unspecified).
  templateId: integer("template_id").references(() => templates.id),
  adType: text("ad_type").default("Static").notNull(),
  stage: text("stage"),
  geo: text("geo"),
  status: adStatus("status").default("draft").notNull(),
  launchedAt: date("launched_at"),
  pausedAt: date("paused_at"),
  tags: jsonb("tags").$type<Record<string, unknown>>().default({}),
  composition: jsonb("composition").$type<import("@/lib/composition/types").Composition>(),
  /** Demo data from the seed. The "Dummy data" switch hides these. */
  isSample: boolean("is_sample").default(false).notNull(),
  /** Where the finished file lives (Drive link) and its captions file, from the DAM sheet or an upload. */
  fileUrl: text("file_url"),
  srtUrl: text("srt_url"),
  /** Google Drive file ID, used to show a thumbnail. */
  driveFileId: text("drive_file_id"),
  /** The linked Drive file's real type (e.g. video/mp4), read from Drive; "" when Drive wouldn't say. Null until checked. */
  fileMime: text("file_mime"),
  campaign: text("campaign"),
  contentTag: text("content_tag"),
  /** Carousel slides: [{n, fileId}] in order. */
  slides: jsonb("slides").$type<{ n: number; fileId?: string; url?: string; label?: string }[]>(),
});

export const metricsDaily = pgTable(
  "metrics_daily",
  {
    adId: integer("ad_id").references(() => ads.id).notNull(),
    day: date("day").notNull(),
    spend: real("spend").default(0).notNull(),
    impressions: integer("impressions").default(0).notNull(),
    clicks: integer("clicks").default(0).notNull(),
    conversions: integer("conversions").default(0).notNull(),
    videoStarts: integer("video_starts"),
    videoCompletions: integer("video_completions"),
    extra: jsonb("extra").$type<Record<string, number>>().default({}),
    source: text("source").notNull(), // csv | meta | linkedin | google
    // The report date of the file each group of columns came from. A file older than this can't overwrite them.
    perfAsOf: date("perf_as_of"),
    convAsOf: date("conv_as_of"),
    /** The upload (import_log.batch_id) whose report put each part in place, so deleting an upload removes exactly its numbers. */
    perfBatch: text("perf_batch"),
    convBatch: text("conv_batch"),
  },
  (t) => [primaryKey({ columns: [t.adId, t.day] })],
);

// Totals from weekly, monthly and quarterly exports: same columns as metrics_daily plus `period`; `day` is the first
// day of the period. Kept apart so they never overwrite or double-count the daily numbers.
export const metricsPeriod = pgTable(
  "metrics_period",
  {
    adId: integer("ad_id").references(() => ads.id).notNull(),
    period: text("period").notNull(), // weekly | monthly | quarterly
    day: date("period_start").notNull(),
    spend: real("spend").default(0).notNull(),
    impressions: integer("impressions").default(0).notNull(),
    clicks: integer("clicks").default(0).notNull(),
    conversions: integer("conversions").default(0).notNull(),
    videoStarts: integer("video_starts"),
    videoCompletions: integer("video_completions"),
    extra: jsonb("extra").$type<Record<string, number>>().default({}),
    source: text("source").notNull(),
    perfAsOf: date("perf_as_of"),
    convAsOf: date("conv_as_of"),
    /** The upload (import_log.batch_id) whose report put each part in place, so deleting an upload removes exactly its numbers. */
    perfBatch: text("perf_batch"),
    convBatch: text("conv_batch"),
  },
  (t) => [primaryKey({ columns: [t.adId, t.period, t.day] })],
);

// One row per uploaded performance or conversion file, so every change to the numbers can be traced to a file.
export const importLog = pgTable("import_log", {
  id: serial("id").primaryKey(),
  batchId: text("batch_id").notNull().unique(),
  platform: text("platform").notNull(),
  kind: text("kind").notNull(), // performance | conversions
  period: text("period").default("daily").notNull(), // daily | weekly | monthly | quarterly
  fileName: text("file_name"),
  reportDate: date("report_date"),
  uploadedAt: timestamp("uploaded_at", { withTimezone: true }).defaultNow().notNull(),
  days: integer("days").default(0).notNull(),
  updatedDays: integer("updated_days").default(0).notNull(),
  newerKeptDays: integer("newer_kept_days").default(0).notNull(),
  adsMatched: integer("ads_matched").default(0).notNull(),
  adsCreated: integer("ads_created").default(0).notNull(),
  adsSkipped: integer("ads_skipped").default(0).notNull(),
  spend: real("spend").default(0).notNull(),
  impressions: bigint("impressions", { mode: "number" }).default(0).notNull(),
  conversions: integer("conversions").default(0).notNull(),
});

// Links a platform's own ad name or ID (as it appears in its exports) to an Ad Studio ad.
export const adAliases = pgTable(
  "ad_aliases",
  {
    platform: text("platform").notNull(),
    externalKey: text("external_key").notNull(),
    adId: integer("ad_id").references(() => ads.id, { onDelete: "cascade" }).notNull(),
    createdAt: timestamp("created_at").defaultNow().notNull(),
  },
  (t) => [primaryKey({ columns: [t.platform, t.externalKey] })],
);

// Ads in an uploaded report that couldn't be placed. Their rows are kept, so matching one by hand brings its numbers in without another upload.
export const unmatchedAds = pgTable(
  "unmatched_ads",
  {
    id: serial("id").primaryKey(),
    platform: text("platform").notNull(),
    externalKey: text("external_key").notNull(),
    name: text("name").notNull(),
    kind: text("kind").default("performance").notNull(),
    period: text("period").default("daily").notNull(),
    reason: text("reason").default("").notNull(),
    impressions: bigint("impressions", { mode: "number" }).default(0).notNull(),
    spend: real("spend").default(0).notNull(),
    asOf: date("as_of"),
    batchId: text("batch_id"),
    fileName: text("file_name"),
    rows: jsonb("rows").$type<Record<string, unknown>[]>().default([]).notNull(),
    /** Set when someone dismisses it from the queue; it stays here (listed under Ignored) until restored or the file is uploaded again. */
    dismissedAt: timestamp("dismissed_at"),
    createdAt: timestamp("created_at").defaultNow().notNull(),
  },
  (t) => [uniqueIndex("unmatched_ads_key").on(t.platform, t.externalKey, t.kind, t.period)],
);

export const benchmarks = pgTable("benchmarks", {
  id: serial("id").primaryKey(),
  platform: text("platform").notNull(),
  funnel: text("funnel").notNull(),
  metric: text("metric").notNull(),
  value: real("value").notNull(),
  direction: text("direction").$type<"higher" | "lower">().default("higher").notNull(),
  tier: text("tier").$type<"primary" | "secondary">().notNull(),
  source: text("source"),
  asOf: date("as_of"),
});

// Creative Score benchmarks: one row per Platform x Ad type x Funnel stage x Geo (geo null = all geos).
// kpis holds cpm ($), and vtr/completion/ctr/convRate as fractions, convPer1k as a count; a missing
// key means that KPI does not apply. Separate from `benchmarks`, which feeds the readiness scorecard.
export const scoreBenchmarks = pgTable(
  "score_benchmarks",
  {
    id: serial("id").primaryKey(),
    platform: text("platform").notNull(),
    adType: text("ad_type").notNull(),
    stage: text("stage").notNull(),
    geo: text("geo"),
    kpis: jsonb("kpis").$type<Record<string, number>>().notNull(),
    dataStatus: text("data_status").$type<"verified" | "placeholder" | "no-delivery">().default("placeholder").notNull(),
    sampleAds: integer("sample_ads"),
    source: text("source"),
    periodStart: date("period_start"),
    periodEnd: date("period_end"),
  },
  (t) => [uniqueIndex("score_benchmarks_key").on(t.platform, t.adType, t.stage, sql`coalesce(${t.geo}, '')`)],
);

export const scorecards = pgTable("scorecards", {
  id: serial("id").primaryKey(),
  adId: integer("ad_id").references(() => ads.id).notNull(),
  period: text("period").notNull(), // e.g. 2026-Q3
  checks: jsonb("checks").$type<Record<string, boolean | null>>().notNull(),
  notes: text("notes"),
  createdAt: timestamp("created_at").defaultNow().notNull(),
}, (t) => [uniqueIndex("scorecards_ad_period").on(t.adId, t.period)]);

export const experiments = pgTable("experiments", {
  id: serial("id").primaryKey(),
  name: text("name").notNull(),
  variable: text("variable").notNull(), // headline | imagery | cta | offer | layout
  hypothesis: text("hypothesis").notNull(),
  adA: text("ad_a").notNull(), // ad names
  adB: text("ad_b").notNull(),
  status: text("status").$type<"running" | "concluded">().notNull(),
  startedAt: date("started_at").notNull(),
});

export const batches = pgTable("batches", {
  id: serial("id").primaryKey(),
  name: text("name").notNull(),
  status: text("status").$type<"generated" | "exported" | "draft">().notNull(),
  createdBy: text("created_by").notNull(),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  config: jsonb("config").$type<{ concepts: string[]; placements: string[]; deck?: string }>().notNull(),
  adCount: integer("ad_count").notNull(),
  isSample: boolean("is_sample").default(false).notNull(),
});

export const appSettings = pgTable("app_settings", {
  key: text("key").primaryKey(),
  value: jsonb("value").notNull(),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
});

export const assets = pgTable("assets", {
  id: text("id").primaryKey(),
  kind: text("kind").$type<"photo" | "product">().notNull(),
  name: text("name").notNull(),
  origin: text("origin").$type<"upload" | "drive" | "figma">().notNull(),
  originRef: jsonb("origin_ref").$type<Record<string, string>>(),
  storageKey: text("storage_key").notNull(),
  storageKind: text("storage_kind").notNull(),
  contentType: text("content_type").notNull(),
  bytes: integer("bytes").notNull(),
  width: integer("width").notNull(),
  height: integer("height").notNull(),
  approved: boolean("approved").default(false).notNull(),
  createdBy: text("created_by").notNull(),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

// The campaign calendar: one row per planned launch (a campaign on a platform, funnel and geo).
export const campaignPlans = pgTable("campaign_plans", {
  id: serial("id").primaryKey(),
  year: text("year").notNull(),
  launch: text("launch"),
  campaign: text("campaign").notNull(),
  channel: text("channel"),
  platform: text("platform"),
  funnel: text("funnel"),
  format: text("format"),
  ssScs: text("ss_scs"),
  icp: text("icp"),
  geo: text("geo"),
  vendor: text("vendor"),
  notes: text("notes"),
  variants: integer("variants"),
  totalAds: integer("total_ads"),
  status: text("status"),
}, (t) => [uniqueIndex("campaign_plans_row").on(t.year, t.campaign, sql`coalesce(${t.platform}, '')`, sql`coalesce(${t.funnel}, '')`, sql`coalesce(${t.geo}, '')`, sql`coalesce(${t.format}, '')`)]);

// Where ads send people.
export const landingPages = pgTable("landing_pages", {
  id: serial("id").primaryKey(),
  url: text("url").notNull().unique(),
  geo: text("geo"),
  funnel: text("funnel"),
  /** Top / Middle / Bottom of funnel. */
  tier: text("tier"),
  intent: text("intent"),
  goal: text("goal"),
  platform: text("platform"),
  status: text("status").default("active").notNull(),
});

// The Campaign Index tab: one row per campaign + funnel + audience, listing the ad names that ran in it.
export const campaignIndex = pgTable("campaign_index", {
  id: serial("id").primaryKey(),
  campaign: text("campaign").notNull(),
  ssScs: text("ss_scs"),
  geo: text("geo"),
  month: text("month"),
  year: text("year"),
  funnel: text("funnel"),
  abTest: text("ab_test"),
  icp: text("icp"),
  platforms: text("platforms"),
  format: text("format"),
  placement: text("placement"),
  /** Ad names as the sheet writes them (no size suffix). */
  adNames: jsonb("ad_names").$type<string[]>().notNull(),
});

// The copy that runs around an ad on each platform (headline, primary text, CTA, URL), from the sheet's Copy & LP Repository tab.
export const adCopy = pgTable("ad_copy", {
  id: serial("id").primaryKey(),
  /** The ad's name without its size suffix, e.g. PowerfulInsights062025. */
  adName: text("ad_name").notNull(),
  platform: text("platform").notNull(),
  copyType: text("copy_type").notNull(),
  carousel: integer("carousel"),
  text: text("text").notNull(),
  charLimit: integer("char_limit"),
  cta: text("cta"),
  geo: text("geo"),
  url: text("url"),
  campaign: text("campaign"),
});

// Daily on-page numbers per landing page path, from Amplitude chart exports (page views, form fills, sign-ups).
export const lpSiteDaily = pgTable(
  "lp_site_daily",
  {
    path: text("path").notNull(),
    day: date("day").notNull(),
    metric: text("metric").notNull(), // views | forms | signups
    value: integer("value").notNull(),
  },
  (t) => [primaryKey({ columns: [t.path, t.day, t.metric] })],
);

export const userRole = pgEnum("user_role", ["admin", "contributor", "viewer"]);

/** People who have signed in, or were added ahead of time. Email is the identity; viewer is the default role. */
export const users = pgTable("users", {
  email: text("email").primaryKey(),
  name: text("name").notNull(),
  role: userRole("role").default("viewer").notNull(),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  lastSeenAt: timestamp("last_seen_at"),
});

/** Sign-ins, role changes and edits, newest first on the admin Activity page. */
export const activityLog = pgTable("activity_log", {
  id: serial("id").primaryKey(),
  at: timestamp("at").defaultNow().notNull(),
  email: text("email").notNull(),
  name: text("name").notNull(),
  event: text("event").notNull(),
  detail: text("detail"),
});

/** The messaging library's content tags (Brand, Product and Feature tabs of the Paid Messaging sheet). The id is the number used in ad names. */
export const contentTags = pgTable("content_tags", {
  id: text("id").primaryKey(),
  source: text("source").notNull(),
  category: text("category").notNull().default(""),
  topic: text("topic").notNull(),
  description: text("description").notNull().default(""),
  keywords: text("keywords").notNull().default(""),
  lp: text("lp").notNull().default(""),
  type: text("type").notNull().default(""),
  tier: text("tier").notNull().default(""),
  pillar: text("pillar").notNull().default(""),
  icp: text("icp").notNull().default(""),
  ssScs: text("ss_scs").notNull().default(""),
  funnel: text("funnel").notNull().default(""),
  geo: text("geo").notNull().default(""),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
});
