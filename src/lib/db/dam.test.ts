import { eq } from "drizzle-orm";
import { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";
import { beforeAll, describe, expect, it, vi } from "vitest";
import * as schema from "@/db/schema";
import type { Db } from "@/db";
import { detectSheet, parseAdRepository, parseCalendar, parseCampaignIndex, parseLandingPages, thumbIndex, toObjects } from "@/lib/import/dam";
import { setAdCampaign, listCampaignNames, linkAdToDriveFile, damSuggestions, mapAdToDam, searchDamAds, linkImportedAds, attachDrivePictures, coverage, groupByCampaign, pickFile, importCalendar, importDamAds, importLandingPages, listCampaignPlans, listLandingPages } from "./dam";
import { listAds } from "./repo";

vi.mock("server-only", () => ({}));

let db: Db;
beforeAll(async () => {
  const d = drizzle(new PGlite(), { schema });
  await migrate(d, { migrationsFolder: "./drizzle" });
  db = d as unknown as Db;
}, 60_000);

const AD_HEAD = ["SS/SCS", "ICP", "Geo", "Platform", "Funnel", "Format", "Content Tag", "CreativeName", "Slide # (Carousel Only)", "Month", "Year", "Size", "File Name", "Ad Name", "Link to File", "Link to SRT", "Campaign Name", "Thumbnail Preview", "Status", "Date Launched", "Date Paused"];
const adRow = (o: Record<string, string>) => AD_HEAD.map((h) => o[h] ?? "");
const THUMB_HEAD = ["Folder Path", "File Name", "Image URL", "File ID", "Google Hosted URL", "CreativeDescription", "File Name Clean"];

describe("DAM sheet parsing", () => {
  it("recognises each tab by its columns", () => {
    expect(detectSheet(AD_HEAD)).toBe("ads");
    expect(detectSheet(THUMB_HEAD)).toBe("thumbs");
    expect(detectSheet(["URL", "Geo", "Page Intent"])).toBe("landing");
    expect(detectSheet(["Launch", "Campaign", "Total Ads"])).toBe("calendar");
    expect(detectSheet(["a", "b"])).toBeNull();
  });

  it("builds ads with thumbnails from the file-ID tab, groups carousel slides and keeps rows with no usable size", () => {
    const thumbs = thumbIndex(toObjects([THUMB_HEAD, ["/x", "SS_A_1200x1200.PNG", "", "FILE1", "", "", "SS_A_1200x1200"], ["/x", "SS_C_s1.png", "", "S1", "", "", "SS_C_s1"], ["/x", "SS_C_s2.png", "", "S2", "", "", "SS_C_s2"]]).rows);
    const { rows } = toObjects([
      AD_HEAD,
      adRow({ "SS/SCS": "SS", ICP: "Gen Biz", Geo: "US", Platform: "LI", Funnel: "Interest", Format: "Static", CreativeName: "Alpha", Month: "11", Year: "2024", Size: "1200x1200", "File Name": "SS_A_1200x1200", "Ad Name": "Alpha112024", "Campaign Name": "Gen Biz", Status: "Archived" }),
      adRow({ Platform: "Meta", Funnel: "Awareness", Format: "Carousel", CreativeName: "Beta", "Slide # (Carousel Only)": "2", Month: "3", Year: "2025", Size: "1080x1080", "File Name": "SS_C_s2", "Ad Name": "Beta032025", Status: "Live" }),
      adRow({ Platform: "Meta", Funnel: "Awareness", Format: "Carousel", CreativeName: "Beta", "Slide # (Carousel Only)": "1", Month: "3", Year: "2025", Size: "1080x1080", "File Name": "SS_C_s1", "Ad Name": "Beta032025", Status: "Live" }),
      adRow({ Platform: "LI", CreativeName: "Gamma", Size: "Various", Status: "Live" }),
    ]);
    const { ads, skipped } = parseAdRepository(rows, thumbs);
    expect(skipped).toHaveLength(0);
    expect(ads.map((a) => a.name)).toEqual(["Alpha112024_1200x1200", "Beta032025_1080x1080", "Gamma_NoSize"]);
    expect(ads[0]).toMatchObject({ platform: "linkedin", stage: "Interest", status: "retired", geo: "US", driveFileId: "FILE1", launchedAt: "2024-11-01" });
    expect(ads[1]).toMatchObject({ platform: "meta", adType: "Carousel", driveFileId: "S1", status: "live" });
    expect(ads[1].slides?.map((s) => s.n)).toEqual([1, 2]);
  });

  it("reads landing pages and the calendar", () => {
    const lp = parseLandingPages(toObjects([["URL", "Geo", "Funnel", "T/M/BOF", "Page Intent", "Platform", "Status"], ["https://a.com/", "DE", "Intent", "BOF", "Conversions", "LinkedIn", "Archived"], ["https://a.com/", "DE", "", "", "", "", ""], ["nope", "", "", "", "", "", ""]]).rows);
    expect(lp).toEqual([{ url: "https://a.com/", geo: "DE", funnel: "Intent", tier: "Bottom", intent: "Conversions", goal: undefined, platform: "linkedin", status: "archived" }]);
    const plans = parseCalendar(toObjects([["Launch", "Campaign", "Platform", "Funnel", "Geo", "Format", "Total Ads", "Status", "Value", "Min Ads"], ["Jan 7", "Trends", "Reddit", "Interest", "US", "Copy", "9", "Live", "Linkedin", "4"], ["", "", "", "", "", "", "", "", "Native", "36"]]).rows, "2026");
    expect(plans).toHaveLength(1);
    expect(plans[0]).toMatchObject({ campaign: "Trends", platform: "reddit", totalAds: 9, year: "2026" });
  });
});

describe("DAM import", () => {
  it("adds ads with thumbnails, fills an existing ad without changing its status, and is idempotent", async () => {
    const parse = (status: string) => parseAdRepository(toObjects([AD_HEAD, adRow({ Platform: "LI", Funnel: "Interest", Format: "Static", CreativeName: "Omega", Month: "06", Year: "2026", Size: "1200x628", "File Name": "F1", "Ad Name": "Omega062026", "Campaign Name": "Camp A", Status: status })]).rows, new Map([["f1", "DRIVEID"]]));
    expect(await importDamAds(db, parse("Archived").ads)).toMatchObject({ created: 1, updated: 0 });
    const first = (await listAds(db)).find((a) => a.name === "Omega062026_1200x628")!;
    expect(first).toMatchObject({ status: "retired", campaign: "Camp A", imageUrl: expect.stringContaining("DRIVEID"), fileUrl: expect.stringContaining("DRIVEID") });
    expect(await importDamAds(db, parse("Live").ads)).toMatchObject({ created: 0, updated: 1 });
    expect((await listAds(db)).find((a) => a.name === first.name)!.status).toBe("retired");
  });

  it("builds a carousel from C1..C5 slide rows and mirrors it onto the LinkedIn-named twin", async () => {
    const rows = [1, 2, 3].map((n) => adRow({ Platform: "LI", Format: "Carousel", CreativeName: "MoreSurveys", Month: "10", Year: "2026", Size: "1200x1200", "Slide # (Carousel Only)": `C${n}`, "File Name": `S${n}`, "Ad Name": "MoreSurveys102026", "Campaign Name": "Camp C" }));
    const parsed = parseAdRepository(toObjects([AD_HEAD, ...rows]).rows, new Map([["s1", "ID1"], ["s2", "ID2"], ["s3", "ID3"]]));
    expect(parsed.ads).toHaveLength(1);
    expect(parsed.ads[0].slides).toEqual([{ n: 1, fileId: "ID1", label: "C1" }, { n: 2, fileId: "ID2", label: "C2" }, { n: 3, fileId: "ID3", label: "C3" }]);
    // The same carousel listed again for another platform doesn't double its slides.
    const both = parseAdRepository(toObjects([AD_HEAD, ...rows, ...[1, 2, 3].map((n) => adRow({ Platform: "Meta", Format: "Carousel", CreativeName: "MoreSurveys", Month: "10", Year: "2026", Size: "1200x1200", "Slide # (Carousel Only)": `C${n}`, "File Name": `M${n}`, "Ad Name": "MoreSurveys102026" }))]).rows, new Map());
    expect(both.ads[0].slides).toHaveLength(3);
    const twin = "LI_Carousel_MoreSurveys102026_Design_Static_1200x1200_Oct_";
    await importDamAds(db, parsed.ads);
    const base = (await db.select().from(schema.ads).where(eq(schema.ads.name, "MoreSurveys102026_1200x1200")))[0];
    await db.insert(schema.ads).values({ creativeId: base.creativeId, name: twin, platform: "linkedin", placement: "linkedin-feed", adType: "Static" });
    await importDamAds(db, parsed.ads);
    const got = (await db.select().from(schema.ads).where(eq(schema.ads.name, twin)))[0];
    expect(got.slides).toHaveLength(3);
    expect(got.adType).toBe("Carousel");
    expect(got.campaign).toBe("Camp C");
  });

  it("reads audio rows that have no pixel size, named by length", () => {
    const row = (format: string) => adRow({ Platform: "TTD", Format: format, CreativeName: "ListenMatter", Month: "09", Year: "2026", "Ad Name": "ListenMatter092026", "File Name": "L", "Campaign Name": "Camp" });
    const { ads, skipped } = parseAdRepository(toObjects([AD_HEAD, row("15s Audio "), row("30s Audio")]).rows, new Map());
    expect(skipped).toEqual([]);
    expect(ads.map((a) => [a.name, a.adType, a.platform])).toEqual([["ListenMatter092026_15s", "Audio", "ttd"], ["ListenMatter092026_30s", "Audio", "ttd"]]);
  });

  it("never skips a row for lacking pixel size: ratio, length or format name it instead", () => {
    const row = (o: Record<string, string>) => adRow({ Platform: "LI", CreativeName: "Trends", Month: "01", Year: "2026", "Ad Name": "Trends012026", "File Name": "T", ...o });
    const { ads, skipped } = parseAdRepository(toObjects([AD_HEAD, row({ Format: "30s Video", Size: "9:16" }), row({ Format: "30s Video", Size: "1:1" }), row({ Format: "Text" }), row({ Format: "Static", Size: "1080x1350" })]).rows, new Map());
    expect(skipped).toEqual([]);
    expect(ads.map((a) => [a.name, a.width, a.height])).toEqual([["Trends012026_30s_9-16", 608, 1080], ["Trends012026_30s_1-1", 1080, 1080], ["Trends012026_Text", 1080, 1080], ["Trends012026_1080x1350", 1080, 1350]]);
  });

  it("saves landing pages and replaces a year of calendar rows", async () => {
    await importLandingPages(db, [{ url: "https://a.com/", status: "active" }]);
    await importLandingPages(db, [{ url: "https://a.com/", status: "archived", geo: "US" }]);
    expect(await listLandingPages(db)).toMatchObject([{ url: "https://a.com/", status: "archived", geo: "US" }]);
    await importCalendar(db, [{ year: "2026", campaign: "A", platform: "linkedin", totalAds: 4, status: "Live" }, { year: "2026", campaign: "B", platform: "meta", totalAds: 2, status: "Live" }]);
    await importCalendar(db, [{ year: "2026", campaign: "A", platform: "linkedin", totalAds: 5, status: "Live" }]);
    const plans = await listCampaignPlans(db);
    expect(plans).toHaveLength(1);
    expect(coverage(plans, [{ platform: "linkedin", status: "live" }, { platform: "linkedin", status: "live" }])).toEqual([{ platform: "linkedin", planned: 5, actual: 2 }]);
  });
});

describe("Campaign Index", () => {
  const rows: Record<string, string>[] = [
    { "Campaign Name": "Feb RR 2025", "Assets Received (Month)": "April ", "Assets Received (Year)": "2025", Funnels: "Interest", "A/B Tests": "N/A", ICP: "Marketer", "Platforms/Vendors": "LinkedIn", Tab: "Ad Repository", "Ad Format": "Single Image", Ads: "CreationFasterV1042025\nOnePlaceV1042025 - C1-C3\nGhost042025" },
    { "Campaign Name": "Today's SVMK", Funnels: "Awareness", Tab: "Sponsorship/Direct Buy Repository", Ads: "AdminPlace112026" },
  ];
  it("is detected and keeps only Ad Repository rows", () => {
    expect(detectSheet(["Campaign Name", "Funnels", "Ads", "Tab"])).toBe("index");
    const r = parseCampaignIndex(rows);
    expect(r.otherTabs).toBe(1);
    expect(r.rows).toHaveLength(1);
    expect(r.rows[0].adNames).toEqual(["CreationFasterV1042025", "OnePlaceV1042025", "Ghost042025"]);
    expect(r.rows[0].month).toBe("April");
  });
  it("groups ads by campaign, folding sizes into one tile", () => {
    const parsed = parseCampaignIndex(rows).rows;
    const idx = parsed.map((p, i) => ({ id: i, ssScs: null, geo: null, month: null, year: null, funnel: p.funnel ?? null, abTest: null, icp: null, platforms: null, format: null, placement: null, campaign: p.campaign, adNames: p.adNames }));
    const ad = (name: string, w: number, h: number, imageUrl?: string) => ({ name, width: w, height: h, imageUrl, status: "live", platform: "linkedin" });
    const [g] = groupByCampaign(idx, [ad("CreationFasterV1042025_1200x1200", 1200, 1200), ad("CreationFasterV1042025_1200x628", 1200, 628, "/api/drive/abc"), ad("OnePlaceV1042025_1200x1200", 1200, 1200)]);
    expect(g.adCount).toBe(2);
    expect(g.pictureCount).toBe(1);
    expect(g.rows[0].ads[0].sizes).toBe(2);
    expect(g.rows[0].ads[0].cover.imageUrl).toBe("/api/drive/abc");
    expect(g.rows[0].missing).toBe(1);
  });
});

describe("Drive picture lookup", () => {
  it("picks the newest file for a size and attaches it to creatives without a picture", async () => {
    const f: { name: string; modifiedTime?: string }[] = [{ name: "SS_Gen Biz_US_LI_P2T_Static_PicLookup112026_1200x1200.png", modifiedTime: "2026-10-01" }, { name: "SS_Gen Biz_US_LI_P2T_Static_PicLookup112026_1200x1200.png", modifiedTime: "2026-11-01" }, { name: "x_PicLookup112026_1200x628.png" }];
    expect(pickFile(f, 1200, 1200)?.modifiedTime).toBe("2026-11-01");
    expect(pickFile(f, 300, 250)).toBeUndefined();
    await importDamAds(db, [{ name: "PicLookup112026_1200x1200", conceptKey: "PicLookup", platform: "linkedin", width: 1200, height: 1200, adType: "image", status: "live", tags: { persona: [], source: "dam" } }]);
    const r1 = await attachDrivePictures(db, async () => [{ id: "FILEID12345678", name: "SS_x_PicLookup112026_1200x1200.png" }]);
    expect(r1.found).toBe(1);
    const ad = (await listAds(db)).find((a) => a.name === "PicLookup112026_1200x1200")!;
    expect(ad.imageUrl).toBe("/api/drive/FILEID12345678");
    expect(ad.fileUrl).toContain("FILEID12345678");
    expect((await attachDrivePictures(db, async () => [], r1.nextAfter)).done).toBe(true);
  });
});

describe("concept key from the Ad Name", () => {
  it("keeps the content tag so it matches performance-export names", () => {
    const { ads } = parseAdRepository([{ CreativeName: "GoodCompany", "Content Tag": "101", "Ad Name": "101GoodCompany102026", Size: "1200x1200", Month: "10", Year: "2026", Platform: "LI", Status: "Live", "File Name": "f" }], new Map([["f", "ID12345678901"]]));
    expect(ads[0].conceptKey).toBe("101GoodCompany");
    expect(ads[0].name).toBe("101GoodCompany102026_1200x1200");
    expect(ads[0].driveFileId).toBe("ID12345678901");
  });
});

describe("linkImportedAds", () => {
  it("matches report-created ads to their DAM ad by name and flags the rest", async () => {
    const { rows } = toObjects([
      AD_HEAD,
      adRow({ Platform: "YouTube", Funnel: "Awareness", Format: "Video", CreativeName: "LinkTest", Month: "8", Year: "2026", Size: "1920x1080", "File Name": "LT_1920x1080", "Ad Name": "LinkTest082026", "Link to File": "https://drive.google.com/file/d/LINKFILE12345678/view", Status: "Live" }),
    ]);
    const parsed = parseAdRepository(rows, new Map([["lt_1920x1080", "LINKFILE12345678"]]));
    await importDamAds(db, parsed.ads);
    const [dam] = await db.select().from(schema.ads).where(eq(schema.ads.name, parsed.ads[0].name));
    const mk = (name: string) => db.insert(schema.ads).values({ creativeId: dam.creativeId, name, platform: "youtube", placement: "youtube-video", adType: "Video", status: "live", tags: { persona: [], source: "youtube-import" } });
    await mk("LinkTest082026_1920x1080_youtube");
    await mk("Orphan012026_15s");
    const r = await linkImportedAds(db);
    expect(r).toEqual({ matched: 1, missing: 1, review: 0 });
    const [hit] = await db.select().from(schema.ads).where(eq(schema.ads.name, "LinkTest082026_1920x1080_youtube"));
    expect(hit.driveFileId).toBe("LINKFILE12345678");
    expect(hit.tags).toMatchObject({ damMatch: parsed.ads[0].name });
    const [miss] = await db.select().from(schema.ads).where(eq(schema.ads.name, "Orphan012026_15s"));
    expect(miss.tags).toMatchObject({ damMissing: true });
  });
});

describe("choosing a DAM ad by hand", () => {
  it("flags close matches for review, suggests them, and maps the chosen one", async () => {
    const { rows } = toObjects([
      AD_HEAD,
      adRow({ Platform: "YouTube", Funnel: "Awareness", Format: "30s Video", CreativeName: "Pick", Month: "9", Year: "2026", Size: "1280x720", "File Name": "PK_1280x720", "Ad Name": "Pick092026", "Link to File": "https://drive.google.com/file/d/PICKFILE123456789/view", Status: "Live", "Campaign Name": "Pick Camp" }),
    ]);
    const parsed = parseAdRepository(rows, new Map([["pk_1280x720", "PICKFILE123456789"]]));
    await importDamAds(db, parsed.ads);
    const [dam] = await db.select().from(schema.ads).where(eq(schema.ads.name, parsed.ads[0].name));
    await db.insert(schema.ads).values({ creativeId: dam.creativeId, name: "Pick092026_15s", platform: "youtube", placement: "youtube-video", adType: "Video", status: "live", tags: { persona: [], source: "youtube-import" } });
    const r = await linkImportedAds(db);
    expect(r.review).toBeGreaterThanOrEqual(1);
    const [flagged] = await db.select().from(schema.ads).where(eq(schema.ads.name, "Pick092026_15s"));
    expect(flagged.tags).toMatchObject({ damMissing: true, damReview: true });

    const options = await damSuggestions(db, "Pick092026_15s");
    expect(options.map((o) => o.name)).toContain(parsed.ads[0].name);
    expect((await searchDamAds(db, "Pick09")).map((o) => o.name)).toContain(parsed.ads[0].name);

    expect(await mapAdToDam(db, "Pick092026_15s", parsed.ads[0].name)).toBe(true);
    const [mapped] = await db.select().from(schema.ads).where(eq(schema.ads.name, "Pick092026_15s"));
    expect(mapped).toMatchObject({ driveFileId: "PICKFILE123456789", campaign: "Pick Camp" });
    expect(mapped.tags).toMatchObject({ damMatch: parsed.ads[0].name });
    expect(mapped.tags).not.toHaveProperty("damMissing");
    // The picture shows right away: the ad's creative now points at the matched Drive file.
    const [pic] = await db.select().from(schema.creatives).where(eq(schema.creatives.id, mapped.creativeId));
    expect(pic.imageUrl).toContain("PICKFILE123456789");
    // A hand-made match survives the next automatic pass.
    await linkImportedAds(db);
    const [again] = await db.select().from(schema.ads).where(eq(schema.ads.name, "Pick092026_15s"));
    expect(again.tags).toMatchObject({ damMatch: parsed.ads[0].name });
    expect(await mapAdToDam(db, "nope", parsed.ads[0].name)).toBe(false);
  });
});

describe("linking a report ad to a pasted Drive link", () => {
  it("sets the file, clears the warning and survives the next automatic pass", async () => {
    const [any] = await db.select().from(schema.ads).limit(1);
    await db.insert(schema.ads).values({ creativeId: any.creativeId, name: "Pasted092026_15s", platform: "youtube", placement: "youtube-video", adType: "Video", status: "live", tags: { persona: [], source: "youtube-import", damMissing: true } });
    expect(await linkAdToDriveFile(db, "Pasted092026_15s", "not a link")).toMatch(/Google Drive/);
    expect(await linkAdToDriveFile(db, "Pasted092026_15s", "https://drive.google.com/file/d/PASTEDFILE123456789/view?usp=sharing")).toBeNull();
    await linkImportedAds(db);
    const [ad] = await db.select().from(schema.ads).where(eq(schema.ads.name, "Pasted092026_15s"));
    expect(ad).toMatchObject({ driveFileId: "PASTEDFILE123456789", fileUrl: "https://drive.google.com/file/d/PASTEDFILE123456789/view" });
    expect(ad.tags).toMatchObject({ damLinked: true });
    expect(ad.tags).not.toHaveProperty("damMissing");
    // The picture comes with the link, so the placeholder goes away.
    const [pic] = await db.select().from(schema.creatives).where(eq(schema.creatives.id, ad.creativeId));
    expect(pic.imageUrl).toBe("/api/drive/PASTEDFILE123456789");
    // A DAM-sheet ad takes a pasted link too, keeping its own tags.
    await db.insert(schema.ads).values({ creativeId: any.creativeId, name: "DamPaste092026_15s", platform: "linkedin", placement: "linkedin-feed", adType: "Video", status: "live", tags: { persona: [], source: "dam-sheet" } });
    expect(await linkAdToDriveFile(db, "DamPaste092026_15s", "https://drive.google.com/file/d/DAMPASTE123456789/view")).toBeNull();
    const [dam] = await db.select().from(schema.ads).where(eq(schema.ads.name, "DamPaste092026_15s"));
    expect(dam).toMatchObject({ driveFileId: "DAMPASTE123456789" });
    expect(dam.tags).toMatchObject({ source: "dam-sheet" });
    expect(await linkAdToDriveFile(db, "nope", "https://drive.google.com/file/d/X123456789012/view")).toMatch(/wasn't found/);
  });
});

describe("putting a report ad in a DAM campaign", () => {
  it("accepts only Campaign Index names, only for report ads, and shows the ad under that campaign", async () => {
    const [any] = await db.select().from(schema.ads).limit(1);
    await db.insert(schema.campaignIndex).values({ campaign: "Camp Test", adNames: ["SomethingElse012026"] });
    await db.insert(schema.ads).values({ creativeId: any.creativeId, name: "CampPick092026_15s", platform: "youtube", placement: "youtube-video", adType: "Video", status: "live", tags: { persona: [], source: "youtube-import" } });
    expect(await listCampaignNames(db)).toContain("Camp Test");
    expect(await setAdCampaign(db, "CampPick092026_15s", "Nope")).toMatch(/Campaign Index/);
    expect(await setAdCampaign(db, any.name, "Camp Test")).toMatch(/report/);
    expect(await setAdCampaign(db, "CampPick092026_15s", "Camp Test")).toBeNull();
    const [ad] = await db.select().from(schema.ads).where(eq(schema.ads.name, "CampPick092026_15s"));
    expect(ad.campaign).toBe("Camp Test");
    const idx = await db.select().from(schema.campaignIndex);
    const g = groupByCampaign(idx, [{ name: ad.name, width: 1920, height: 1080, status: "live", platform: "youtube", campaign: "Camp Test" }]).find((x) => x.campaign === "Camp Test")!;
    expect(g.rows[0].ads.map((a) => a.name)).toContain("CampPick092026_15s");
  });
});
