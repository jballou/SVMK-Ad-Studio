import { describe, expect, it } from "vitest";
import { dateRangeParams, recentQuarters } from "./range";
import { adTotalsInRange } from "./range-stats";
import { buildReport } from "./report";
import type { AdRecord } from "@/lib/ads/types";

const pt = (adName: string, day: string, impressions: number, clicks = 0, conversions = 0, spend = 1) => ({ adName, day, spend, impressions, clicks, conversions });
const ad = (name: string, platform: string, funnel?: string) => ({ name, id: name, conceptKey: name.replace(/\d.*/, ""), platform, tags: { persona: [], funnel } }) as unknown as AdRecord;

describe("date ranges", () => {
  it("lists the last quarters up to the current one, oldest first", () => {
    expect(recentQuarters("2026-12-07").map((q) => [q.label, q.from, q.to])).toEqual([["Q1 2026", "2026-01-01", "2026-03-31"], ["Q2 2026", "2026-04-01", "2026-06-30"], ["Q3 2026", "2026-07-01", "2026-09-30"], ["Q4 2026", "2026-10-01", "2026-12-31"]]);
    expect(recentQuarters("2026-02-01", 2).map((q) => q.label)).toEqual(["Q4 2025", "Q1 2026"]);
  });
  it("accepts only an ordered pair of real dates", () => {
    expect(dateRangeParams("2026-01-01", "2026-03-31")).toEqual({ from: "2026-01-01", to: "2026-03-31" });
    expect(dateRangeParams("2026-04-01", "2026-03-31")).toBeUndefined();
    expect(dateRangeParams("x", "2026-03-31")).toBeUndefined();
  });
  it("counts daily rows in the range, and period rows for ads with no daily rows there", () => {
    const daily = [pt("A", "2026-02-01", 100), pt("A", "2026-05-01", 900)];
    const period = [{ adName: "B", platform: "meta", period: "monthly" as const, day: "2026-02-01", spend: 5, impressions: 500, clicks: 5, conversions: 1 }, { adName: "B", platform: "meta", period: "monthly" as const, day: "2026-05-01", spend: 5, impressions: 50, clicks: 0, conversions: 0 }];
    const q1 = adTotalsInRange(daily, period, "2026-01-01", "2026-03-31");
    expect(q1.get("A")?.impressions).toBe(100);
    expect(q1.get("B")?.impressions).toBe(500);
  });
});

describe("buildReport", () => {
  it("totals the ads in scope for the range, with breakdowns, top creatives and highlights", () => {
    const ads = [ad("Alpha012026_1x1", "linkedin", "Top"), ad("Beta012026_1x1", "meta", "Bottom"), ad("Quiet012026_1x1", "meta")];
    const daily = [pt("Alpha012026_1x1", "2026-02-02", 10_000, 100, 5, 200), pt("Beta012026_1x1", "2026-02-03", 5_000, 25, 1, 50), pt("Beta012026_1x1", "2026-06-03", 999, 9, 9, 9)];
    const r = buildReport({ ads, daily, period: [], from: "2026-01-01", to: "2026-03-31", mediaOf: () => "Static", platformLabel: (p) => p.toUpperCase() });
    expect(r.adsInScope).toBe(3);
    expect(r.adsWithData).toBe(2);
    expect(r.totals).toMatchObject({ impressions: 15_000, clicks: 125, conversions: 6, spend: 250 });
    expect(r.byPlatform.map((p) => [p.label, p.ads])).toEqual([["LINKEDIN", 1], ["META", 1]]);
    expect(r.byMedia).toHaveLength(1);
    expect(r.byFunnel.map((f) => f.label).sort()).toEqual(["Bottom", "Top"]);
    expect(r.top[0].name).toBe("Alpha012026_1x1");
    expect(r.highlights.join(" ")).toMatch(/2 ads delivered 15K impressions/);
    expect(r.highlights.join(" ")).toMatch(/LINKEDIN took 80% of spend/);
  });
  it("is empty, without highlights, when nothing ran in the range", () => {
    const r = buildReport({ ads: [ad("Alpha012026_1x1", "linkedin")], daily: [], period: [], from: "2026-01-01", to: "2026-03-31", mediaOf: () => "Static", platformLabel: (p) => p });
    expect(r).toMatchObject({ adsWithData: 0, highlights: [], top: [] });
  });
});
