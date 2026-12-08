import { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";
import { eq } from "drizzle-orm";
import { beforeAll, describe, expect, it, vi } from "vitest";
import * as schema from "@/db/schema";
import type { Db } from "@/db";
import type { MetricRow, SourceAd } from "@/lib/metrics/csv";
import { runPerformanceImport } from "./performance-import";
import { deleteImportData, listImports, previewImportDelete } from "./import-log";
import { adFromDriveFile, listQueue, unmatchedForAd, listUnmatched, matchUnmatched, countUnmatched, dismissUnmatched, restoreUnmatched, listIgnored } from "./unmatched";
import { createBatch, getDailyMetrics, listAds } from "./repo";

vi.mock("server-only", () => ({}));

let db: Db;
beforeAll(async () => {
  const d = drizzle(new PGlite(), { schema });
  await migrate(d, { migrationsFolder: "./drizzle" });
  db = d as unknown as Db;
  // An ad built in Ad Studio, which a LinkedIn export will refer to by its own name.
  await createBatch(db, {
    name: "seed", createdBy: "t", placements: ["linkedin-single-image"],
    concepts: [{ key: "Existing", tags: { persona: [] } }],
    ads: [{ conceptKey: "Existing", name: "Existing062026_1200x628", platform: "linkedin", placement: "linkedin-single-image", width: 1200, height: 628, tags: { persona: [] } }],
  });
}, 60_000);

const src = (over: Partial<SourceAd> & { key: string; name: string }): SourceAd => ({ impressions: 1000, status: "Active", kind: "Sponsored Update", adSet: "SVMK_LI_Evergreen_US_EN_Core_Marketing_Interest_RT_In-Feed_", objective: "Website visits", firstDay: "2026-11-02", lastDay: "2026-11-03", ...over });
const row = (name: string, id: string, day: string, impressions: number, spend = 10): MetricRow => ({ adName: name, externalId: id, day, spend, impressions, clicks: 5, conversions: 1 });

const iso = (ago: number) => new Date(Date.now() - ago * 86_400_000).toISOString().slice(0, 10);
const NEW = "LI_Carousel_333WoomWanted012026_Design_Static_1080x1080_Feb_V1";
const MATCH = "LI_In-Feed_Existing062026_Design_Static_1200x628_June_V1";

describe("runPerformanceImport", () => {
  it("creates unknown ads from their names, matches existing ones by concept + month + size, skips Message ads, and asks nothing", async () => {
    const res = await runPerformanceImport(db, {
      platform: "linkedin",
      ads: [src({ key: "1", externalId: "1", name: NEW }), src({ key: "2", externalId: "2", name: MATCH }), src({ key: "3", externalId: "3", name: "Build a data-informed strategy", kind: "Sponsored Messaging" })],
      rows: [row(NEW, "1", "2026-11-02", 1000), row(NEW, "1", "2026-11-03", 900), row(MATCH, "2", "2026-11-02", 500), row("Build a data-informed strategy", "3", "2026-11-02", 50)],
    });
    expect(res.status).toBe("done");
    if (res.status !== "done") return;
    expect(res.summary).toMatchObject({ created: 1, matched: 1, days: 3, impressions: 2400 });
    expect(res.summary.skipped).toEqual([{ name: "Build a data-informed strategy", reason: "Message ad (no image dimensions)" }]);

    const made = (await listAds(db)).find((a) => a.name === NEW)!;
    expect(made).toMatchObject({ platform: "linkedin", adType: "Carousel", stage: "Interest", geo: "US", width: 1080, height: 1080, status: "live" });
    expect(made.tags.persona).toEqual(["Marketing"]);
    expect(made.launchedAt).toBe("2026-11-02");
    expect((await getDailyMetrics(db)).filter((d) => d.adName === "Existing062026_1200x628")).toHaveLength(1);
  });

  it("is quiet when the same file is uploaded again, and links by ID so a renamed ad still matches", async () => {
    const again = await runPerformanceImport(db, { platform: "linkedin", ads: [src({ key: "1", externalId: "1", name: NEW + "_renamed" })], rows: [row(NEW + "_renamed", "1", "2026-11-02", 1000), row(NEW + "_renamed", "1", "2026-11-03", 900)] });
    expect(again).toMatchObject({ status: "done", summary: { created: 0, matched: 1, days: 2 } });
  });

  const stored = async (name: string, day: string) => {
    const [ad] = await db.select().from(schema.ads).where(eq(schema.ads.name, name));
    return (await db.select().from(schema.metricsDaily)).find((d) => d.adId === ad.id && d.day === day)!;
  };

  it("newest report wins: a newer file replaces a day, an older one can't", async () => {
    const input = { platform: "linkedin", ads: [src({ key: "1", externalId: "1", name: NEW })] };
    const newer = await runPerformanceImport(db, { ...input, rows: [row(NEW, "1", "2026-11-02", 1200)], asOf: iso(0) });
    expect(newer).toMatchObject({ status: "done", summary: { days: 1, updatedDays: 1, keptDays: 0 } });
    expect((await stored(NEW, "2026-11-02")).impressions).toBe(1200);
    const older = await runPerformanceImport(db, { ...input, rows: [row(NEW, "1", "2026-11-02", 900)], asOf: iso(10) });
    expect(older).toMatchObject({ status: "done", summary: { days: 0, keptDays: 1 } });
    expect((await stored(NEW, "2026-11-02")).impressions).toBe(1200);
  });

  it("merges conversions by type without touching performance, and an untyped total can't overwrite typed conversions", async () => {
    const input = { platform: "linkedin", ads: [src({ key: "1", externalId: "1", name: NEW })] };
    const conv = await runPerformanceImport(db, { ...input, kind: "conversions", typed: true, asOf: iso(0), rows: [{ adName: NEW, externalId: "1", day: "2026-11-02", spend: 0, impressions: 0, clicks: 0, conversions: 3, conv: { free_signup: 3, mql: 1 } }] });
    expect(conv).toMatchObject({ status: "done", summary: { kind: "conversions", days: 1, conversions: 3 } });
    let d = await stored(NEW, "2026-11-02");
    expect(d).toMatchObject({ impressions: 1200, conversions: 3, extra: { c_free_signup: 3, c_mql: 1 } });
    // A later performance file carries LinkedIn's all-types total (99); the typed headline (3) stays, the performance fields update.
    await runPerformanceImport(db, { ...input, rows: [{ ...row(NEW, "1", "2026-11-02", 1500), conversions: 99 }], asOf: iso(0) });
    d = await stored(NEW, "2026-11-02");
    expect(d).toMatchObject({ impressions: 1500, conversions: 3, extra: { c_free_signup: 3 } });
  });

  it("keeps monthly totals apart (period store) from the daily numbers", async () => {
    const input = { platform: "linkedin", ads: [src({ key: "1", externalId: "1", name: NEW })], period: "monthly" as const };
    const res = await runPerformanceImport(db, { ...input, asOf: iso(0), rows: [row(NEW, "1", "2026-11-01", 93_354)] });
    expect(res).toMatchObject({ status: "done", summary: { period: "monthly", days: 1 } });
    const [ad] = await db.select().from(schema.ads).where(eq(schema.ads.name, NEW));
    expect((await db.select().from(schema.metricsPeriod)).find((d) => d.adId === ad.id && d.period === "monthly")?.impressions).toBe(93_354);
    expect((await db.select().from(schema.metricsDaily)).find((d) => d.adId === ad.id && d.day === "2026-11-01")).toBeUndefined();
  });

  it("matches YouTube and Trade Desk creatives to the concept's Ad Studio ad, and skips ones Ad Studio doesn't have", async () => {
    await createBatch(db, {
      name: "yt", createdBy: "t", placements: ["youtube-video"],
      concepts: [{ key: "Floating", tags: { persona: [] } }],
      ads: [{ conceptKey: "Floating", name: "Floating032025_1920x1080", platform: "youtube", placement: "youtube-video", width: 1920, height: 1080, tags: { persona: [] } }],
    });
    const yt = (name: string) => ({ key: name, name, impressions: 10 });
    const res = await runPerformanceImport(db, {
      platform: "youtube", asOf: iso(0),
      ads: [yt("Floating032025_15s"), yt("Missing032025_6s")],
      rows: [{ adName: "Floating032025_15s", day: "2026-03-01", spend: 5, impressions: 100, clicks: 2, conversions: 0, videoCompletions: 40 }, { adName: "Missing032025_6s", day: "2026-03-01", spend: 1, impressions: 10, clicks: 0, conversions: 0 }],
    });
    expect(res).toMatchObject({ status: "done", summary: { matched: 1, created: 0, days: 1 } });
    if (res.status === "done") expect(res.summary.skipped.map((k) => k.name)).toContain("Missing032025_6s");
    expect(await stored("Floating032025_1920x1080", "2026-03-01")).toMatchObject({ impressions: 100, videoCompletions: 40, source: "youtube" });
  });

  it("reports ads it can't place with their weight, and adds them from their names when asked (a name taken by another platform gets a suffix)", async () => {
    const yt = (name: string, impressions: number) => ({ key: name, name, impressions });
    const ads = [yt("Gap032025_15s", 900), yt("Gap032025_30s", 100), yt("NoShape", 5)];
    const rows = ads.map((a) => ({ adName: a.name, day: "2026-03-02", spend: 2, impressions: a.impressions, clicks: 1, conversions: 0 }));
    const first = await runPerformanceImport(db, { platform: "youtube", asOf: iso(0), ads, rows });
    if (first.status !== "done") throw new Error("expected done");
    expect(first.summary.skippedTotal).toBe(3);
    expect(first.summary.skipped.map((k) => [k.name, k.addable])).toEqual([["Gap032025_15s", true], ["Gap032025_30s", true], ["NoShape", false]]);
    const second = await runPerformanceImport(db, { platform: "youtube", asOf: iso(0), ads, rows, decisions: { addMissing: true } });
    expect(second).toMatchObject({ status: "done", summary: { created: 2, days: 2, skippedTotal: 1 } });
    expect(await stored("Gap032025_15s", "2026-03-02")).toMatchObject({ impressions: 900 });
    // The same creative on Trade Desk: the name is taken, so it is added with the platform on the end.
    const ttd = await runPerformanceImport(db, { platform: "ttd", asOf: iso(0), ads: [yt("Gap032025_15s", 50)], rows: [{ adName: "Gap032025_15s", day: "2026-03-02", spend: 1, impressions: 50, clicks: 0, conversions: 0 }], decisions: { addMissing: true } });
    expect(ttd).toMatchObject({ status: "done", summary: { created: 1 } });
    expect(await stored("Gap032025_15s_ttd", "2026-03-02")).toMatchObject({ impressions: 50 });
  });

  it("deleting an upload removes only what its report put in place", async () => {
    const name = "LI_Carousel_DelTest012026_Design_Static_1080x1080_Feb_V1";
    const base = { platform: "linkedin", asOf: iso(0), ads: [src({ key: "d1", externalId: "d1", name })] };
    await runPerformanceImport(db, { ...base, rows: [row(name, "d1", "2026-02-02", 700, 9)], batchId: "perf-1", fileName: "perf.csv" });
    await runPerformanceImport(db, { ...base, kind: "conversions", typed: true, rows: [{ ...row(name, "d1", "2026-02-02", 0, 0), conversions: 4, conv: { free_signup: 4 } }], batchId: "conv-1", fileName: "conv.csv" });
    const logs = await listImports(db, 50);
    const conv = logs.find((l) => l.batchId === "conv-1")!, perf = logs.find((l) => l.batchId === "perf-1")!;
    expect(await previewImportDelete(db, conv.id)).toMatchObject({ adDays: 1, entries: 1, kind: "conversions" });
    await deleteImportData(db, conv.id);
    expect(await stored(name, "2026-02-02")).toMatchObject({ impressions: 700, spend: 9, conversions: 0, convAsOf: null });
    await deleteImportData(db, perf.id);
    const ad = (await db.select().from(schema.ads).where(eq(schema.ads.name, name)))[0];
    expect((await db.select().from(schema.metricsDaily)).filter((d) => d.adId === ad.id)).toEqual([]);
    expect((await listImports(db, 50)).some((l) => l.batchId === "perf-1" || l.batchId === "conv-1")).toBe(false);
  });

  it("asks which ad when two Ad Studio ads fit one LinkedIn ad", async () => {
    await createBatch(db, {
      name: "dupes", createdBy: "t", placements: ["linkedin-single-image"],
      concepts: [{ key: "Twin", tags: { persona: [] } }, { key: "twin", tags: { persona: [] } }],
      ads: [
        { conceptKey: "Twin", name: "Twin062026_1200x1200", platform: "linkedin", placement: "linkedin-single-image", width: 1200, height: 1200, tags: { persona: [] } },
        { conceptKey: "twin", name: "twin062026_1200x1200", platform: "linkedin", placement: "linkedin-single-image", width: 1200, height: 1200, tags: { persona: [] } },
      ],
    });
    const name = "LI_static_Twin062026_Design_Static_1200x1200_June_";
    const input = { platform: "linkedin", ads: [src({ key: "9", externalId: "9", name })], rows: [row(name, "9", "2026-11-04", 10)] };
    const ask = await runPerformanceImport(db, input);
    expect(ask).toMatchObject({ status: "needs-decisions", conflicts: [{ kind: "ambiguous", key: "9" }] });
    const done = await runPerformanceImport(db, { ...input, decisions: { pick: { "9": "twin062026_1200x1200" } } });
    expect(done).toMatchObject({ status: "done", summary: { matched: 1, created: 0 } });
  });
});

describe("names that give an aspect ratio instead of a size", () => {
  it("matches 1:1 to the concept's square ad and ignores the ', 30s' the platform adds", async () => {
    const { parseLinkedInAdName, sizeForRatio } = await import("@/lib/import/linkedin");
    const p = parseLinkedInAdName("LI_Video_KnowItAll082025, 30s_Design_Video_1:1_Aug_")!;
    expect(p).toMatchObject({ conceptKey: "KnowItAll", month: "082025", seconds: 30, ratio: 1, adType: "Video" });
    expect(p.width).toBeUndefined();
    expect(sizeForRatio(1, "Video")).toEqual({ width: 1920, height: 1920 });
    expect(sizeForRatio(16 / 9, "Video")).toEqual({ width: 1920, height: 1080 });
    expect(sizeForRatio(7, "Video")).toBeNull();
  });

  it("places it on the existing ad with that ratio, and creates one at the usual size when none exists", async () => {
    await createBatch(db, {
      name: "ratio", createdBy: "t", placements: ["linkedin-single-image"],
      concepts: [{ key: "RatioTest", tags: { persona: [] } }],
      ads: [
        { conceptKey: "RatioTest", name: "RatioTest082025_1920x1920", platform: "linkedin", placement: "linkedin-single-image", width: 1920, height: 1920, tags: { persona: [] } },
        { conceptKey: "RatioTest", name: "RatioTest082025_1080x1920", platform: "linkedin", placement: "linkedin-single-image", width: 1080, height: 1920, tags: { persona: [] } },
      ],
    });
    const sq = "LI_Video_RatioTest082025, 30s_Design_Video_1:1_Aug_";
    const land = "LI_Video_RatioTest082025, 30s_Design_Video_16:9_Aug_";
    const res = await runPerformanceImport(db, { platform: "linkedin", ads: [src({ key: "r1", externalId: "r1", name: sq }), src({ key: "r2", externalId: "r2", name: land })], rows: [row(sq, "r1", "2026-11-02", 700), row(land, "r2", "2026-11-02", 300)] });
    expect(res.status).toBe("done");
    if (res.status !== "done") return;
    expect(res.summary).toMatchObject({ matched: 1, created: 1, skippedTotal: 0 });
    const made = (await listAds(db)).find((a) => a.name === land)!;
    expect(made).toMatchObject({ width: 1920, height: 1080 });
  });
});

describe("conversion reports on their own", () => {
  it("match the ads already in Ad Studio by concept + month + size, with no performance report uploaded first", async () => {
    const name = "LI_In-Feed_Existing062026_Design_Static_1200x628_June_V1";
    const res = await runPerformanceImport(db, {
      platform: "linkedin", kind: "conversions", typed: true, asOf: iso(0),
      ads: [src({ key: "c1", externalId: "c1", name })],
      rows: [{ adName: name, externalId: "c1", day: "2026-11-05", spend: 0, impressions: 0, clicks: 0, conversions: 4, conv: { free_signup: 4 } }],
    });
    expect(res).toMatchObject({ status: "done", summary: { matched: 1, skippedTotal: 0, conversions: 4 } });
  });
});

describe("Meta reports", () => {
  it("place a name with no size on the concept's main Meta ad, and keep the monthly numbers apart", async () => {
    await createBatch(db, {
      name: "meta", createdBy: "t", placements: ["meta-feed"],
      concepts: [{ key: "MetaConcept", tags: { persona: [] } }],
      ads: [
        { conceptKey: "MetaConcept", name: "MetaConcept092026_1440x1440", platform: "meta", placement: "meta-feed", width: 1440, height: 1440, tags: { persona: [] } },
        { conceptKey: "MetaConcept", name: "MetaConcept092026_1440x1800", platform: "meta", placement: "meta-feed", width: 1440, height: 1800, tags: { persona: [] } },
      ],
    });
    const fb = "FB_In-Feed_MetaConcept092026_Design_Static__Oct_";
    const res = await runPerformanceImport(db, { platform: "meta", period: "monthly", ads: [src({ key: "m1", externalId: "m1", name: fb })], rows: [{ ...row(fb, "m1", "2026-10-01", 900), clicks: 30 }] });
    expect(res).toMatchObject({ status: "done", summary: { matched: 1, skippedTotal: 0, period: "monthly" } });
    const sq = "FB_Carousel_MetaConcept092026_Design_Static_4:5_Oct_";
    const sized = await runPerformanceImport(db, { platform: "meta", period: "monthly", ads: [src({ key: "m2", externalId: "m2", name: sq })], rows: [row(sq, "m2", "2026-10-01", 400)] });
    expect(sized).toMatchObject({ status: "done", summary: { matched: 1 } });
  });
});

describe("the unmatched queue", () => {
  it("dismissing keeps the line under Ignored, and restoring puts it back in the queue", async () => {
    const name = "NoShapeEither";
    await runPerformanceImport(db, { platform: "youtube", asOf: iso(0), ads: [{ key: name, name, impressions: 500 }], rows: [{ adName: name, day: "2026-03-02", spend: 2, impressions: 500, clicks: 1, conversions: 0 }] });
    const before = await countUnmatched(db);
    const mine = (await listUnmatched(db)).items.find((i) => i.name === name)!;
    await dismissUnmatched(db, mine.id);
    expect(await countUnmatched(db)).toBe(before - 1);
    expect((await listUnmatched(db)).items.some((i) => i.name === name)).toBe(false);
    expect((await listIgnored(db)).some((i) => i.type === "report" && i.name === name)).toBe(true);
    await restoreUnmatched(db, mine.id);
    expect(await countUnmatched(db)).toBe(before);
    expect((await listIgnored(db)).some((i) => i.name === name)).toBe(false);
  });
  it("keeps ads it can't place with their numbers, and a hand match brings the numbers in and clears the queue", async () => {
    const name = "LI_In-Feed_NoSizeHere_Design_Static";
    const res = await runPerformanceImport(db, { platform: "linkedin", rows: [row(name, "q1", "2026-11-02", 700), row(name, "q1", "2026-11-03", 300)], ads: [src({ key: "q1", name, externalId: "q1", impressions: 1000 })], batchId: "unmatched-1", fileName: "x.csv" });
    expect(res.status).toBe("done");
    const before = await countUnmatched(db);
    const mine = (await listUnmatched(db)).items.find((i) => i.name === name)!;
    expect(mine).toMatchObject({ platform: "linkedin", name, impressions: 1000, days: 2 });
    const m = await matchUnmatched(db, mine.id, "Existing062026_1200x628");
    expect(m).toEqual({ ok: true, days: 2 });
    expect(await countUnmatched(db)).toBe(before - 1);
    const daily = (await getDailyMetrics(db)).filter((d) => d.adName === "Existing062026_1200x628");
    expect(daily.reduce((a, d) => a + d.impressions, 0)).toBeGreaterThanOrEqual(1000);
    // The link is saved: the same ad in a later file places itself.
    const again = await runPerformanceImport(db, { platform: "linkedin", rows: [row(name, "q1", "2026-11-04", 50)], ads: [src({ key: "q1", name, externalId: "q1", impressions: 50 })], batchId: "unmatched-2" });
    expect(again.status === "done" && again.summary.skippedTotal).toBe(0);
  });
  it("won't match an ad to another platform's ad", async () => {
    await runPerformanceImport(db, { platform: "linkedin", rows: [row("LI_In-Feed_Other_Design_Static", "q2", "2026-11-02", 10)], ads: [src({ key: "q2", name: "LI_In-Feed_Other_Design_Static", externalId: "q2", impressions: 10 })], batchId: "unmatched-3" });
    const mine = (await listUnmatched(db)).items.find((i) => i.name === "LI_In-Feed_Other_Design_Static")!;
    expect((await matchUnmatched(db, mine.id, "NoSuchAd")).ok).toBe(false);
  });
});

describe("making an ad from a Drive file", () => {
  it("reads concept, month and size from the file name, or the real size when the name has none", () => {
    expect(adFromDriveFile({ id: "a", name: "SS_Gen Biz_US_Meta_Awareness_368MissingPieces052026_1080x1080.png", video: false })).toEqual({ name: "368MissingPieces052026_1080x1080", conceptKey: "368MissingPieces", width: 1080, height: 1080 });
    expect(adFromDriveFile({ id: "b", name: "Dodgeball092026.mp4", video: true, width: 1440, height: 2560 })).toEqual({ name: "Dodgeball092026_1440x2560", conceptKey: "Dodgeball", width: 1440, height: 2560 });
    expect(adFromDriveFile({ id: "c", name: "random file.png", video: false, width: 10, height: 10 })).toBeNull();
  });
});

describe("linking missing data to an ad", () => {
  it("lists the unplaced report ads on the ad's platform, the ones sharing its concept first", async () => {
    await runPerformanceImport(db, { platform: "linkedin", rows: [row("LI_In-Feed_Existing_Design_Static", "z1", "2026-11-02", 400)], ads: [src({ key: "z1", name: "LI_In-Feed_Existing_Design_Static", externalId: "z1", impressions: 400 })], batchId: "missing-1" });
    await runPerformanceImport(db, { platform: "linkedin", rows: [row("LI_In-Feed_Unrelated_Design_Static", "z2", "2026-11-02", 900)], ads: [src({ key: "z2", name: "LI_In-Feed_Unrelated_Design_Static", externalId: "z2", impressions: 900 })], batchId: "missing-2" });
    const list = await unmatchedForAd(db, "Existing062026_1200x628");
    const names = list.map((c) => c.name);
    expect(names.indexOf("LI_In-Feed_Existing_Design_Static")).toBeLessThan(names.indexOf("LI_In-Feed_Unrelated_Design_Static"));
    expect(list.find((c) => c.name === "LI_In-Feed_Existing_Design_Static")?.likely).toBe(true);
    expect(await unmatchedForAd(db, "NoSuchAd")).toEqual([]);
  });
});

describe("the combined queue", () => {
  it("lists unplaced report ads, ads missing a DAM entry, and ads with no numbers on a platform that has some", async () => {
    await createBatch(db, {
      name: "queue", createdBy: "t", placements: ["linkedin-single-image"],
      concepts: [{ key: "Quiet", tags: { persona: [] } }, { key: "Orphan", tags: { persona: [] } }],
      ads: [
        { conceptKey: "Quiet", name: "Quiet062026_1200x628", platform: "linkedin", placement: "linkedin-single-image", width: 1200, height: 628, tags: { persona: [] } },
        { conceptKey: "Orphan", name: "Orphan062026_1200x628", platform: "linkedin", placement: "linkedin-single-image", width: 1200, height: 628, tags: { persona: [], damMissing: true } as never },
      ],
    });
    await db.update(schema.ads).set({ status: "live" }).where(eq(schema.ads.name, "Quiet062026_1200x628"));
    const q = await listQueue(db);
    expect(q.items.some((i) => i.type === "report")).toBe(true);
    expect(q.items.find((i) => i.name === "Orphan062026_1200x628")?.type).toBe("dam");
    expect(q.items.find((i) => i.name === "Quiet062026_1200x628")?.type).toBe("nodata");
  });
});
