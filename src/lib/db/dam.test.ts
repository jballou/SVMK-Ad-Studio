import { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";
import { beforeAll, describe, expect, it, vi } from "vitest";
import * as schema from "@/db/schema";
import type { Db } from "@/db";
import { detectSheet, parseAdRepository, parseCalendar, parseLandingPages, thumbIndex, toObjects } from "@/lib/import/dam";
import { coverage, importCalendar, importDamAds, importLandingPages, listCampaignPlans, listLandingPages } from "./dam";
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

  it("builds ads with thumbnails from the file-ID tab, groups carousel slides and skips rows it can't use", () => {
    const thumbs = thumbIndex(toObjects([THUMB_HEAD, ["/x", "SS_A_1200x1200.PNG", "", "FILE1", "", "", "SS_A_1200x1200"], ["/x", "SS_C_s1.png", "", "S1", "", "", "SS_C_s1"], ["/x", "SS_C_s2.png", "", "S2", "", "", "SS_C_s2"]]).rows);
    const { rows } = toObjects([
      AD_HEAD,
      adRow({ "SS/SCS": "SS", ICP: "Gen Biz", Geo: "US", Platform: "LI", Funnel: "Interest", Format: "Static", CreativeName: "Alpha", Month: "11", Year: "2024", Size: "1200x1200", "File Name": "SS_A_1200x1200", "Ad Name": "Alpha112024", "Campaign Name": "Gen Biz", Status: "Archived" }),
      adRow({ Platform: "Meta", Funnel: "Awareness", Format: "Carousel", CreativeName: "Beta", "Slide # (Carousel Only)": "2", Month: "3", Year: "2025", Size: "1080x1080", "File Name": "SS_C_s2", "Ad Name": "Beta032025", Status: "Live" }),
      adRow({ Platform: "Meta", Funnel: "Awareness", Format: "Carousel", CreativeName: "Beta", "Slide # (Carousel Only)": "1", Month: "3", Year: "2025", Size: "1080x1080", "File Name": "SS_C_s1", "Ad Name": "Beta032025", Status: "Live" }),
      adRow({ Platform: "LI", CreativeName: "Gamma", Size: "Various", Status: "Live" }),
    ]);
    const { ads, skipped } = parseAdRepository(rows, thumbs);
    expect(skipped).toHaveLength(1);
    expect(ads.map((a) => a.name)).toEqual(["Alpha112024_1200x1200", "Beta032025_1080x1080"]);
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
