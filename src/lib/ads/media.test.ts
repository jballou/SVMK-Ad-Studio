import { describe, expect, it } from "vitest";
import { formatKind, isVideoAd, mediaOf } from "@/components/ads/badges";
import { driveIdOf, playSource, slideImages, slideList, videoSource } from "./media";

const ID = "1AbCdEfGhIjKlMnOpQrStUvWxYz012345";
describe("media helpers", () => {
  it("reads Drive IDs from links", () => {
    expect(driveIdOf(`https://drive.google.com/file/d/${ID}/view?usp=sharing`)).toBe(ID);
    expect(driveIdOf(`https://drive.google.com/open?id=${ID}`)).toBe(ID);
    expect(driveIdOf("not a link")).toBeUndefined();
  });
  it("finds where a video plays", () => {
    expect(videoSource({ fileUrl: `https://drive.google.com/file/d/${ID}/view` })).toMatchObject({ kind: "drive", embed: `https://drive.google.com/file/d/${ID}/preview` });
    expect(videoSource({ fileUrl: "https://youtu.be/dQw4w9WgXcQ" })).toMatchObject({ kind: "youtube" });
    expect(videoSource({ driveFileId: ID })?.kind).toBe("drive");
    expect(videoSource({})).toBeNull();
  });
  it("orders carousel slides and skips ones without a file", () => {
    expect(slideImages({ slides: [{ n: 2, fileId: "bbbbbbbbbbbbbbbbbbbb" }, { n: 1, fileId: "aaaaaaaaaaaaaaaaaaaa" }, { n: 3 }] })).toEqual(["/api/drive/aaaaaaaaaaaaaaaaaaaa", "/api/drive/bbbbbbbbbbbbbbbbbbbb"]);
  });
});

describe("ad type", () => {
  const ad = (platform: string, adType?: string, placement = "x") => ({ platform, adType, placement });
  it("keeps YouTube static ads out of video, and gives carousels their own type", () => {
    expect(formatKind(ad("youtube", "Video"))).toBe("Video");
    expect(formatKind(ad("youtube", "Static"))).toBe("Static");
    expect(isVideoAd(ad("youtube", "Static"))).toBe(false);
    expect(formatKind(ad("linkedin", "Carousel"))).toBe("Carousel");
    expect(mediaOf(ad("linkedin", "Carousel"))).toBe("Carousel");
    expect(formatKind(ad("ctv", "Video"))).toBe("CTV");
  });
});

describe("slideList", () => {
  it("orders slides and labels them from the sheet's Slide # (or #n)", () => {
    const [A, B, C] = ["A", "B", "C"].map((c) => ID.replace(/^./, c));
    expect(slideList({ slides: [{ n: 2, fileId: B, label: "C2" }, { n: 1, fileId: A, label: "C1" }, { n: 3, fileId: C }, { n: 4 }] })).toEqual([
      { src: `/api/drive/${A}`, label: "C1" }, { src: `/api/drive/${B}`, label: "C2" }, { src: `/api/drive/${C}`, label: "#3" },
    ]);
  });
});

describe("audio ads", () => {
  it("are their own kind, filed under the Audio media filter", () => {
    expect(formatKind({ platform: "ttd", adType: "Audio", placement: "ttd-default" })).toBe("Audio");
    expect(mediaOf({ platform: "ttd", adType: "Audio", placement: "ttd-default" })).toBe("Audio");
  });
});

describe("file type decides the media", () => {
  const ad = { platform: "linkedin", adType: "Single Image", placement: "LinkedIn single image" };
  it("uses the Drive file's real type over the sheet's", () => {
    expect(formatKind(ad)).toBe("Static");
    expect(formatKind({ ...ad, fileMime: "video/mp4" })).toBe("Video");
    expect(formatKind({ ...ad, fileMime: "audio/mpeg" })).toBe("Audio");
    expect(formatKind({ ...ad, adType: "Video", fileMime: "image/png" })).toBe("Static");
    expect(formatKind({ ...ad, adType: "Video" })).toBe("Video");
  });
});

describe("playSource", () => {
  it("plays audio ads from Drive, any ad linked to an audio file, and not plain statics", () => {
    const drive = { fileUrl: `https://drive.google.com/file/d/${ID}/view`, driveFileId: ID };
    expect(playSource(drive, "Audio")).toMatchObject({ kind: "audio", embed: `/api/drive/${ID}/audio` });
    expect(playSource(drive, "Video")).toMatchObject({ kind: "video", embed: `/api/drive/${ID}/video` });
    expect(playSource({ fileUrl: "https://youtu.be/dQw4w9WgXcQ" }, "Video")?.kind).toBe("youtube");
    expect(playSource(drive, "Static")).toBeNull();
    expect(playSource({ fileUrl: "https://cdn.example.com/spot.mp3?x=1" }, "Static")).toMatchObject({ kind: "audio", embed: "https://cdn.example.com/spot.mp3?x=1" });
  });
});
