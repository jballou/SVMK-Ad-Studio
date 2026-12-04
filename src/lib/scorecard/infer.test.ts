import { describe, expect, it } from "vitest";
import { campaignAssessments, mergeChecks } from "./infer";

describe("campaignAssessments", () => {
  const ads = [
    { name: "a", campaign: "Spring", status: "live" as const },
    { name: "b", campaign: "Spring", status: "paused" as const },
    { name: "c", campaign: "Old", status: "retired" as const },
    { name: "d", campaign: undefined, status: "live" as const },
  ];
  it("is active when any ad in the campaign is live", () => {
    const m = campaignAssessments(ads);
    expect(m.get("a")?.value).toBe(true);
    expect(m.get("b")?.value).toBe(true);
  });
  it("is not active with no live ad or no campaign", () => {
    const m = campaignAssessments(ads);
    expect(m.get("c")?.value).toBe(false);
    expect(m.get("d")?.value).toBe(false);
  });
});

describe("mergeChecks", () => {
  it("lets a person's answer win over the inferred one", () => {
    expect(mergeChecks({ icpMatch: false }, { icpMatch: { value: true, reason: "", source: "ai" }, ctaMatch: { value: true, reason: "", source: "ai" } })).toEqual({ icpMatch: false, ctaMatch: true });
  });
});
