import { describe, expect, it } from "vitest";
import type { AdRecord } from "@/lib/ads/types";
import { buildWinners, monthOf } from "./winners";

const ad = (name: string, conceptKey: string, funnel: string, platform = "linkedin") => ({ id: name, name, conceptKey, platform, tags: { persona: [], funnel } }) as unknown as AdRecord;
const day = (adName: string, spend: number, impressions: number, clicks: number, conversions: number) => ({ adName, day: "2026-03-10", spend, impressions, clicks, conversions });

describe("buildWinners", () => {
  const ads = [ad("A092025_1x1", "A", "Awareness"), ad("A092025_2x1", "A", "Awareness"), ad("B102025_1x1", "B", "Awareness"), ad("C102025_15s", "C", "Intent")];
  const daily = [day("A092025_1x1", 100, 10000, 100, 2), day("A092025_2x1", 100, 10000, 100, 3), day("B102025_1x1", 150, 20000, 400, 1), day("C102025_15s", 50, 5000, 10, 0)];
  const r = buildWinners(ads, daily, { from: "2026-03-01", to: "2026-03-31" }, () => "Static");
  it("combines sizes of a concept and orders stages", () => {
    const li = r[0];
    expect(li.stages.map((s) => s.stage)).toEqual(["top", "bottom"]);
    const a = li.stages[0].winners.find((w) => w.name === "A")!;
    expect(a.sizes).toBe(2);
    expect(a.totals.spend).toBe(200);
    expect(a.month).toBe("Sep '25");
  });
  it("awards each badge once, and not when there is nothing to compare", () => {
    const top = r[0].stages[0].winners;
    expect(top.find((w) => w.name === "B")!.badges).toContain("Highest CTR");
    expect(top.find((w) => w.name === "A")!.badges).toContain("Cheapest conversion");
    expect(r[0].stages[1].winners[0].badges).toEqual([]);
  });
  it("skips ads outside the window or without impressions", () => {
    expect(buildWinners(ads, daily, { from: "2027-01-01", to: "2027-01-31" }, () => "Static")).toEqual([]);
  });
  it("reads the month from the name", () => { expect(monthOf("X012026_1x1")).toBe("Jan '26"); expect(monthOf("junk")).toBeUndefined(); });
});
