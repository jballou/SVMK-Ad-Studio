import { describe, expect, it } from "vitest";
import { closeMatches, damMatches, nameKey } from "./dam-match";

describe("nameKey", () => {
  it("reads DAM, platform and LinkedIn names the same way", () => {
    expect(nameKey("117TheAnthem082026_15s")).toMatchObject({ concept: "117theanthem", month: "082026", seconds: 15 });
    expect(nameKey("DogWalk042025_6s_16-9")).toMatchObject({ concept: "dogwalk", month: "042025", seconds: 6 });
    expect(nameKey("HornblowerCustomerStory052025_1200x1200_youtube")).toMatchObject({ month: "052025", width: 1200, height: 1200 });
    expect(nameKey("LI_Video_111112GuessRoom032026_Design_Video_1080x1350_Mar_V1")).toMatchObject({ concept: "111112guessroom", month: "032026", width: 1080, height: 1350 });
    expect(nameKey("Something without the convention")).toBeNull();
  });
});

describe("damMatches", () => {
  const dam = [
    { name: "DogWalk042025_6s_16-9", platform: "youtube" },
    { name: "DogWalk042025_6s_9-16", platform: "youtube" },
    { name: "DogWalk042025_1280x720", platform: "youtube" },
    { name: "DogWalk042025_6s_16-9", platform: "ctv" },
  ];
  it("matches on concept, month and length or size, within the platform", () => {
    expect(damMatches({ name: "DogWalk042025_6s", platform: "youtube" }, dam).map((d) => d.name)).toEqual(["DogWalk042025_6s_16-9", "DogWalk042025_6s_9-16"]);
    expect(damMatches({ name: "DogWalk042025_1280x720_youtube", platform: "youtube" }, dam)).toHaveLength(1);
  });
  it("soft-matches the same shape at another scale (300x250 listed, 600x500 filed), but only when no exact size exists", () => {
    const ttd = [{ name: "Forms092026_600x500", platform: "ttd" }, { name: "Forms092026_728x90", platform: "ttd" }];
    expect(damMatches({ name: "Forms092026_300x250", platform: "ttd" }, ttd).map((d) => d.name)).toEqual(["Forms092026_600x500"]);
    expect(damMatches({ name: "Forms092026_600x500", platform: "ttd" }, [{ name: "Forms092026_300x250", platform: "ttd" }]).map((d) => d.name)).toEqual(["Forms092026_300x250"]);
    // An exact size wins over a scaled one.
    expect(damMatches({ name: "Forms092026_300x250", platform: "ttd" }, [...ttd, { name: "Forms092026_300x250", platform: "ttd" }])).toHaveLength(1);
    // A different shape or platform is not a match.
    expect(damMatches({ name: "Forms092026_300x600", platform: "ttd" }, ttd)).toEqual([]);
    expect(damMatches({ name: "Forms092026_300x250", platform: "meta" }, ttd)).toEqual([]);
  });
  it("finds nothing for a different month, length, or (for a size) platform", () => {
    expect(damMatches({ name: "DogWalk052025_6s", platform: "youtube" }, dam)).toEqual([]);
    expect(damMatches({ name: "DogWalk042025_15s", platform: "youtube" }, dam)).toEqual([]);
    // A size-named ad still needs the same platform.
    expect(damMatches({ name: "DogWalk042025_1280x720", platform: "ttd" }, dam)).toEqual([]);
  });
});

describe("closeMatches", () => {
  const dam = [
    { name: "DogWalk042025_6s_16-9", platform: "youtube" },
    { name: "DogWalk042025_1280x720", platform: "youtube" },
    { name: "DogWalk052025_6s_16-9", platform: "youtube" },
    { name: "DogWalk042025_1920x1080", platform: "linkedin" },
    { name: "Other042025_6s_16-9", platform: "youtube" },
  ];
  it("offers same-concept ads, closest first, and never another concept", () => {
    const r = closeMatches({ name: "DogWalk042025_15s", platform: "youtube" }, dam);
    // A length-named report row is a video: pictures of the same concept are not offered.
    expect(r.map((s) => s.ad.name)).toEqual(["DogWalk042025_6s_16-9", "DogWalk052025_6s_16-9"]);
    expect(r[0].reason).toMatch(/same concept and month.*15s isn't one of its durations/);
  });
  it("matches a video on its length and keeps the other cuts of the same size", () => {
    const cuts = [{ name: "HP082026_1920x1080", platform: "linkedin", seconds: 15, lengths: [15, 30] }, { name: "HP082026_1080x1920", platform: "linkedin", seconds: 15, lengths: [15] }];
    expect(damMatches({ name: "HP082026_30s", platform: "ttd" }, cuts).map((d) => d.name)).toEqual(["HP082026_1920x1080"]);
    expect(closeMatches({ name: "HP082026_30s", platform: "ttd" }, cuts)[0].reason).toMatch(/15\/30s 1920x1080: the duration matches/);
  });
  it("returns nothing for a name outside the convention", () => {
    expect(closeMatches({ name: "no convention", platform: "youtube" }, dam)).toEqual([]);
  });
});

describe("length-named video ads", () => {
  const dam = [
    { name: "117TheAnthem082026_1920x1080", platform: "linkedin", seconds: 15 },
    { name: "117TheAnthem082026_1080x1920", platform: "linkedin", seconds: 15 },
    { name: "117TheAnthem082026_1440x1440", platform: "meta", seconds: undefined },
  ];
  it("finds the DAM ads of that length from their Format, on another platform when needed", () => {
    expect(damMatches({ name: "117TheAnthem082026_15s", platform: "youtube" }, dam).map((d) => d.name)).toEqual(["117TheAnthem082026_1080x1920", "117TheAnthem082026_1920x1080"]);
    expect(damMatches({ name: "117TheAnthem082026_30s", platform: "youtube" }, dam)).toEqual([]);
  });
  it("prefers the same platform", () => {
    const withYt = [...dam, { name: "117TheAnthem082026_15s_16-9", platform: "youtube", seconds: 15 }];
    expect(damMatches({ name: "117TheAnthem082026_15s", platform: "youtube" }, withYt).map((d) => d.name)).toEqual(["117TheAnthem082026_15s_16-9"]);
  });
});

describe("DAM rows that differ only by length", () => {
  it("keep every length on the one ad they share", async () => {
    const { parseAdRepository } = await import("./dam");
    const row = (Format: string) => ({ Platform: "LI", Format, CreativeName: "HP", Month: "08", Year: "2026", Size: "1920x1080", "Ad Name": "HP082026", Status: "Live" });
    const { ads } = parseAdRepository([row("15s Video"), row("30s Video")], new Map());
    expect(ads).toHaveLength(1);
    expect(ads[0].tags).toMatchObject({ seconds: 15, lengths: [15, 30] });
  });
  it("lists the other platforms a file runs on instead of dropping them", async () => {
    const { parseAdRepository } = await import("./dam");
    const row = (Platform: string) => ({ Platform, Format: "15s Video", CreativeName: "HM", Month: "08", Year: "2026", Size: "1920x1080", "Ad Name": "HM082026", Status: "Live" });
    const { ads } = parseAdRepository([row("YouTube"), row("CTV"), row("Meta")], new Map());
    expect(ads).toHaveLength(1);
    expect(ads[0].platform).toBe("youtube");
    expect(ads[0].tags.alsoOn).toEqual(["ctv", "meta"]);
  });
});

describe("platforms that overlap", () => {
  it("treats the Trade Desk as one with CTV, audio and OOH, and counts a file's other platforms", async () => {
    const { sameChannel, runsOn, damMatches } = await import("./dam-match");
    expect(sameChannel("ttd", "ctv")).toBe(true);
    expect(sameChannel("ctv", "ttd")).toBe(true);
    expect(sameChannel("ttd", "audio")).toBe(true);
    expect(sameChannel("ttd", "linkedin")).toBe(false);
    expect(sameChannel("ctv", "audio")).toBe(false);
    expect(runsOn({ platform: "youtube", alsoOn: ["ctv"] }, "ttd")).toBe(true);
    const dam = [{ name: "Hm082026_15s", platform: "linkedin", seconds: 15 }, { name: "Hm082026_1920x1080", platform: "youtube", alsoOn: ["ctv"], seconds: 15 }];
    // A Trade Desk row named by length prefers the DAM ads on its channels over the rest.
    expect(damMatches({ name: "Hm082026_15s", platform: "ttd" }, dam).map((d) => d.name)).toEqual(["Hm082026_1920x1080"]);
  });
});
