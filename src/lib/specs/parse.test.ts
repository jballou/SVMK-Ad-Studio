import { describe, expect, it } from "vitest";
import { htmlToText, proposeFromText } from "./parse";
import { withOverride, cleanOverride } from "./overrides";
import type { Placement } from "./platforms";

const base: Placement[] = [
  { key: "linkedin-single-image", platform: "linkedin", label: "LinkedIn single image", sizes: [{ w: 1200, h: 1200 }], copyLimits: [{ field: "headline", max: 70 }, { field: "intro", max: 150 }], mockup: "linkedin-feed", verifiedOn: null },
  { key: "meta-stories-reels", platform: "meta", label: "Facebook / Instagram Stories & Reels (9:16)", sizes: [{ w: 1080, h: 1920 }], safeZone: { top: 0.14, bottom: 0.35 }, mockup: "meta-stories", verifiedOn: null },
  { key: "youtube-shorts", platform: "youtube", label: "YouTube Shorts", sizes: [{ w: 1080, h: 1920 }], mockup: "youtube-shorts", verifiedOn: null },
];

describe("proposeFromText", () => {
  const html = `<html><head><style>x{}</style></head><body>
    <h2>Single image ads</h2>
    <ul><li>Image size: 1200 x 628 or 1200 x 1200 pixels</li><li>Headline: up to 45 characters recommended</li><li>Introductory text: max 150 characters</li></ul>
    <h2>Stories and Reels</h2><p>Keep the top 14% and the bottom 20% free of text. Safe zone applies.</p>
    <table><tr><td>Shorts</td><td>1080 x 1920</td></tr></table></body></html>`;
  const props = proposeFromText(htmlToText(html), base);
  it("proposes only what differs", () => {
    const li = props.find((p) => p.key === "linkedin-single-image")!;
    expect(li.change.sizes).toEqual([{ w: 1200, h: 628 }, { w: 1200, h: 1200 }]);
    expect(li.change.copyLimits).toEqual([{ field: "headline", max: 45 }]); // intro unchanged at 150
    expect(props.find((p) => p.key === "youtube-shorts")).toBeUndefined(); // same size as now
  });
  it("reads safe zones", () => {
    expect(props.find((p) => p.key === "meta-stories-reels")!.change.safeZone).toEqual({ top: 0.14, bottom: 0.2 });
  });
  it("says nothing when the page doesn't mention a placement", () => {
    expect(proposeFromText("Our company history. 1920 x 1080 is nice.", base)).toEqual([]);
  });
});

describe("overrides", () => {
  it("merges copy limits by field and replaces sizes", () => {
    const o = cleanOverride({ sizes: [{ w: 1200, h: 628 }], copyLimits: [{ field: "headline", max: 45 }] })!;
    const p = withOverride(base[0], o);
    expect(p.sizes).toEqual([{ w: 1200, h: 628 }]);
    expect(p.copyLimits).toEqual([{ field: "intro", max: 150 }, { field: "headline", max: 45 }]);
  });
  it("drops junk and out-of-range values", () => {
    expect(cleanOverride({ sizes: [{ w: 5, h: 5 }], copyLimits: [{ field: "x", max: -3 }], ratioRange: { min: 3, max: 1 } })).toBeNull();
    expect(cleanOverride({ sourceUrl: "http://x" })).toBeNull();
  });
});
