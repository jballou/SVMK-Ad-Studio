import { describe, expect, it } from "vitest";
import { copyPlatformKey, parseCopyRepository, stripSize } from "./copy";

describe("parseCopyRepository", () => {
  it("reads a copy row and skips empty ones", () => {
    const rows = parseCopyRepository([
      { CampaignName: "GRR Phase 2 ", AdName: "PowerfulInsights062025", Platform: "Meta", "Copy Type": "Meta Headline", "Carousel # (If Applicable)": "", Copy: "The platform that gets it", "Char Limit": "27", CTA: "Learn More", URL: "https://example.com/x" },
      { AdName: "", Copy: "orphan" },
      { AdName: "X062025", Copy: "" },
    ]);
    expect(rows).toEqual([{ adName: "PowerfulInsights062025", platform: "Meta", copyType: "Meta Headline", carousel: undefined, text: "The platform that gets it", charLimit: 27, cta: "Learn More", geo: undefined, url: "https://example.com/x", campaign: "GRR Phase 2" }]);
  });
  it("maps sheet platforms and ad names to the app's keys", () => {
    expect(copyPlatformKey("Youtube")).toBe("youtube");
    expect(copyPlatformKey("Apple News")).toBe("applenews");
    expect(stripSize("TableauBridge062026_1920x1080")).toBe("TableauBridge062026");
  });
});
