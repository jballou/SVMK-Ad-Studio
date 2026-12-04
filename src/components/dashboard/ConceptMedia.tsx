"use client";

import { useEffect, useRef } from "react";
import { AdArt } from "@/components/ads/AdArt";
import { formatKind } from "@/components/ads/badges";
import { playSource } from "@/lib/ads/media";
import type { AdRecord } from "@/lib/ads/types";

export type ThumbAd = Pick<AdRecord, "name" | "platform" | "adType" | "placement" | "width" | "height" | "art" | "copy" | "imageUrl" | "fileUrl" | "driveFileId">;

/** A looping, silent preview that plays only while it is on screen, so a page of cards doesn't stream every video at once. */
function MutedLoop({ src, poster }: { src: string; poster?: string }) {
  const el = useRef<HTMLVideoElement>(null);
  useEffect(() => {
    const v = el.current;
    if (!v || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const io = new IntersectionObserver(([e]) => { if (e.isIntersecting) v.play().catch(() => {}); else v.pause(); }, { threshold: 0.4 });
    io.observe(v);
    return () => { io.disconnect(); v.pause(); };
  }, []);
  return <video ref={el} src={src} poster={poster} muted loop playsInline preload="none" aria-hidden className="size-full object-contain" />;
}

/**
 * The thumbnail on a winner card: the ad's picture, or, for a video ad with a file, a muted loop. The "Show media"
 * switch in the filter bar hides it by setting data-media="off" on the page's winners area.
 */
export function ConceptMedia({ ad }: { ad: ThumbAd }) {
  const kind = formatKind(ad);
  const source = playSource(ad, kind);
  const video = source?.kind === "video" ? source.embed : undefined;
  return (
    <div data-thumb className="flex h-40 items-center justify-center overflow-hidden rounded-tight bg-brand-neutral-100 [[data-media=off]_&]:hidden">
      {video ? <MutedLoop src={video} poster={ad.imageUrl} /> : (
        <div className="max-w-full" style={{ height: "100%", aspectRatio: `${ad.width} / ${ad.height}` }}>
          <AdArt art={ad.art} copy={ad.copy} width={ad.width} height={ad.height} showCta composition={undefined} imageUrl={ad.imageUrl} audio={kind === "Audio"} className="!h-full" />
        </div>
      )}
    </div>
  );
}
