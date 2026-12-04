import { describe, expect, it } from "vitest";
import { formatKind, isVideoAd, mediaOf } from "@/components/ads/badges";
import { driveIdOf, slideImages, videoSource } from "./media";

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
