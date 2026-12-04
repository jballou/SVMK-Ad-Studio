import { describe, expect, it } from "vitest";
import type { AdRecord } from "@/lib/ads/types";
import { conversionTypes, sliceTotals, videoTotals } from "./overview";

const ad = (name: string, over: Partial<AdRecord> = {}) => ({ name, id: name, platform: "linkedin", tags: { persona: [] }, ...over }) as AdRecord;
const pt = (adName: string, spend: number, extra: Record<string, number> = {}, v: [number?, number?] = []) => ({ adName, day: "2026-11-01", spend, impressions: 1000, clicks: 10, conversions: 1, extra, videoStarts: v[0] ?? null, videoCompletions: v[1] ?? null });

describe("overview", () => {
  it("slices spend by an ad dimension, biggest first, with a bucket for ads without a value", () => {
    const m = new Map([["a", ad("a", { campaign: "X" })], ["b", ad("b", { campaign: "Y" })], ["c", ad("c")]]);
    const rows = sliceTotals([pt("a", 5), pt("b", 20), pt("c", 1)], m, "campaign");
    expect(rows.map((r) => [r.key, r.totals.spend])).toEqual([["Y", 20], ["X", 5], ["Not set", 1]]);
  });
  it("counts an ad toward each of its ICPs", () => {
    const m = new Map([["a", ad("a", { tags: { persona: [], icp: ["CX", "IT"] } })]]);
    expect(sliceTotals([pt("a", 5)], m, "icp").map((r) => r.key).sort()).toEqual(["CX", "IT"]);
  });
  it("adds typed conversions and ignores other extras", () => {
    expect(conversionTypes([pt("a", 1, { c_mql: 2, other: 9 }), pt("a", 1, { c_mql: 3, c_free_signup: 1 })])).toEqual([{ key: "mql", value: 5 }, { key: "free_signup", value: 1 }]);
  });
  it("reports video completion only over rows that have video numbers", () => {
    const v = videoTotals([pt("a", 1, {}, [100, 25]), pt("b", 1)]);
    expect(v).toMatchObject({ starts: 100, completions: 25, rate: 25, ads: 1 });
    expect(videoTotals([pt("b", 1)]).rate).toBeUndefined();
  });
});
