import type { AdRecord } from "./types";

/** The file ID in a Drive link (`/d/ID/view`, `open?id=ID`) or a bare ID. */
export function driveIdOf(v?: string): string | undefined {
  if (!v) return undefined;
  const m = /\/d\/([\w-]{10,100})/.exec(v) ?? /[?&]id=([\w-]{10,100})/.exec(v);
  if (m) return m[1];
  return /^[\w-]{20,100}$/.test(v) ? v : undefined;
}

export type VideoSource = { kind: "drive" | "youtube"; embed: string; open: string };

/** Where an ad's video can be played from: its file link when that is a Drive or YouTube link, else its Drive file. */
export function videoSource(ad: Pick<AdRecord, "fileUrl" | "driveFileId">): VideoSource | null {
  const yt = /(?:youtube\.com\/(?:watch\?v=|embed\/|shorts\/)|youtu\.be\/)([\w-]{11})/.exec(ad.fileUrl ?? "");
  if (yt) return { kind: "youtube", embed: `https://www.youtube.com/embed/${yt[1]}?autoplay=1&rel=0`, open: `https://www.youtube.com/watch?v=${yt[1]}` };
  const id = driveIdOf(ad.fileUrl) ?? driveIdOf(ad.driveFileId);
  return id ? { kind: "drive", embed: `https://drive.google.com/file/d/${id}/preview`, open: `https://drive.google.com/file/d/${id}/view` } : null;
}

/** Picture URLs for a carousel's slides, in order. Empty when the ad isn't a carousel or has no slide files. */
export function slideImages(ad: Pick<AdRecord, "slides">): string[] {
  return slideList(ad).map((s) => s.src);
}

/** Slides in order with the label the DAM sheet gives them in its Slide # column ("C1"), or "#1" when it gave none. */
export function slideList(ad: Pick<AdRecord, "slides">): { src: string; label: string }[] {
  return [...(ad.slides ?? [])]
    .sort((a, b) => a.n - b.n)
    .flatMap((s) => {
      const id = driveIdOf(s.fileId) ?? driveIdOf(s.url);
      return id ? [{ src: `/api/drive/${id}`, label: s.label?.trim() || `#${s.n}` }] : [];
    });
}
