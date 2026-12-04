import { describe, expect, it } from "vitest";
import { adName, checkFields, checkFile, fileName, expandSlides, joinFormat, slideCount, splitFormat, type AssetFields } from "./naming";

const f: AssetFields = { ssScs: "SS", icp: "Gen Biz", geo: "US", platform: "LI", funnel: "Interest", format: "Static", contentTag: "", creativeName: "IntuitiveMeetsPowerful", month: "11", year: "2024", campaign: "Gen Biz M/BOF Refresh", status: "Archived" };

describe("asset naming", () => {
  it("matches the sheet's File Name and Ad Name formulas", () => {
    expect(adName(f)).toBe("IntuitiveMeetsPowerful112024");
    expect(fileName(f, { size: "1200x1200" })).toBe("SS_Gen Biz_US_LI_Interest_Static_IntuitiveMeetsPowerful112024_1200x1200");
  });
  it("glues the content tag to the creative name and puts the slide before the size", () => {
    const c = { ...f, contentTag: "500", format: "Carousel", creativeName: "PeoplePowered" };
    expect(adName(c)).toBe("500PeoplePowered112024");
    expect(fileName(c, { size: "1200X1200".toLowerCase(), slide: "C2" })).toBe("SS_Gen Biz_US_LI_Interest_Carousel_500PeoplePowered112024_C2_1200x1200");
  });
  it("flags what the sheet let through", () => {
    expect(checkFields(f)).toEqual([]);
    expect(checkFields({ ...f, creativeName: "Connect B", campaign: "" })).toHaveLength(2);
    expect(checkFile(f, { size: "16:9", link: "x" })).toEqual(["Size must be pixels like 1200x628, not a ratio."]);
    expect(checkFile({ ...f, format: "Carousel" }, { size: "1200x1200", link: "x" })).toEqual(["Pick the slide for a carousel."]);
  });
});

describe("format and length", () => {
  it("splits and joins the sheet's Format cell", () => {
    expect(splitFormat("15s Video")).toEqual({ kind: "Video", length: "15s" });
    expect(splitFormat("Static")).toEqual({ kind: "Static", length: "" });
    expect(joinFormat("Audio", "30s")).toBe("30s Audio");
    expect(joinFormat("Video", "")).toBe("Video");
    expect(joinFormat("Static", "15s")).toBe("Static");
  });
  it("accepts a kind with an optional length, only for video and audio", () => {
    expect(checkFields({ ...f, format: "Video" })).toEqual([]);
    expect(checkFields({ ...f, format: "60s Video" })).toEqual([]);
    expect(checkFields({ ...f, format: "Static" })).toEqual([]);
    expect(checkFields({ ...f, format: "15s Static" })).toEqual(["Only video and audio have a length."]);
    expect(checkFields({ ...f, format: "Nope" })).toEqual(["Format isn't one of the options."]);
  });
});

describe("carousel slides", () => {
  const c = { ...f, format: "Carousel", slides: "3" };
  it("expands one size into one file per slide", () => {
    expect(slideCount(c)).toBe(3);
    const files = expandSlides(c, { size: "1200x1200", link: "", slideLinks: ["a", "b", "c"] });
    expect(files.map((x) => [x.slide, x.link])).toEqual([["C1", "a"], ["C2", "b"], ["C3", "c"]]);
    expect(fileName(c, files[1])).toContain("_C2_1200x1200");
  });
  it("needs 2 to 9 slides, and leaves other formats alone", () => {
    expect(checkFields({ ...c, slides: "" })).toEqual(["Number of slides must be 2 to 9."]);
    expect(checkFields({ ...c, slides: "10" })).toEqual(["Number of slides must be 2 to 9."]);
    expect(checkFields(c)).toEqual([]);
    const one = { size: "1200x628", link: "x" };
    expect(expandSlides({ ...f, slides: "3" }, one)).toEqual([one]);
  });
});
