import { describe, expect, it } from "vitest";
import { groupLandingPages, lpKey, lpTitle, normalizeLpUrl } from "./links";

describe("landing links", () => {
  it("normalizes spellings of one page", () => {
    const a = normalizeLpUrl("https://www.surveymonkey.com/welcome/home/?utm=1#x");
    expect(a).toBe("surveymonkey.com/welcome/home");
    expect(normalizeLpUrl("surveymonkey.com/welcome/home")).toBe(a);
    expect(lpKey("http://surveymonkey.com/welcome/home/")).toBe(lpKey("https://www.surveymonkey.com/welcome/home"));
  });
  it("titles from the last path part", () => {
    expect(lpTitle("https://www.surveymonkey.com/welcome/get-real-results/")).toBe("Get real results");
    expect(lpTitle("https://www.surveymonkey.com/")).toBe("Home");
  });
  it("groups ads by page, matching name without size and platform", () => {
    const ad = (name: string, platform: string) => ({ name, platform }) as never;
    const ads = [ad("Foo062025_300x250", "linkedin"), ad("Foo062025_1200x628", "linkedin"), ad("Foo062025_300x250", "google")];
    const totals = new Map([["Foo062025_300x250", { spend: 10, impressions: 100, clicks: 5, conversions: 1 }]]);
    const pages = groupLandingPages([{ adName: "Foo062025", platform: "LinkedIn", url: "https://surveymonkey.com/welcome/home/" }, { adName: "Foo062025", platform: "LinkedIn", url: "https://www.surveymonkey.com/welcome/home" }], ads, totals);
    expect(pages).toHaveLength(1);
    expect(pages[0].url).toBe("https://www.surveymonkey.com/welcome/home");
    expect(pages[0].ads.map((a) => a.name)).toEqual(["Foo062025_300x250", "Foo062025_1200x628"]);
    expect(pages[0].totals.spend).toBe(10);
  });
});
