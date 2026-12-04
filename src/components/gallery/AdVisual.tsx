"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { ChevronLeft, ChevronRight, ExternalLink, Pause, Play, X, ZoomIn } from "lucide-react";
import { AdArt } from "@/components/ads/AdArt";
import { AdImage } from "@/components/ads/AdImage";
import { formatKind } from "@/components/ads/badges";
import { playSource, slideList } from "@/lib/ads/media";
import { claimPlayback } from "@/lib/ads/playback";
import type { AdRecord } from "@/lib/ads/types";

type Ad = Pick<AdRecord, "name" | "platform" | "adType" | "placement" | "width" | "height" | "art" | "copy" | "composition" | "imageUrl" | "fileUrl" | "driveFileId" | "slides">;

/** Plays an ad's video in a dialog (Drive preview or YouTube embed). */
function VideoDialog({ name, embed, open, onClose }: { name: string; embed: string; open: string; onClose: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => { ref.current?.showModal(); }, []);
  return (
    <dialog ref={ref} onClose={onClose} onClick={(e) => { if (e.target === ref.current) onClose(); }} aria-label={`Play ${name}`} className="m-auto w-[min(60rem,calc(100%-2rem))] rounded-loose border border-brand-neutral-200 bg-card p-0 text-ink backdrop:bg-black/60">
      <div className="flex items-center justify-between gap-4 border-b border-brand-neutral-200 p-4">
        <p className="min-w-0 truncate text-sm font-medium" title={name}>{name}</p>
        <div className="flex items-center gap-2">
          <a href={open} target="_blank" rel="noreferrer" className="btn btn-sm btn-ghost"><ExternalLink aria-hidden /> Open</a>
          <button type="button" onClick={onClose} aria-label="Close" className="btn btn-sm btn-ghost"><X aria-hidden /></button>
        </div>
      </div>
      <div className="aspect-video w-full bg-black"><iframe src={embed} title={`Video: ${name}`} allow="autoplay; fullscreen; encrypted-media" allowFullScreen className="size-full border-0" /></div>
    </dialog>
  );
}

/** The ad large, in a modal, with the same play button and slide arrows. */
function ZoomDialog({ ad, onClose }: { ad: Ad; onClose: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => { ref.current?.showModal(); }, []);
  return (
    <dialog ref={ref} onClose={onClose} onClick={(e) => { if (e.target === ref.current) onClose(); }} aria-label={`${ad.name}, enlarged`} className="m-auto w-[min(64rem,calc(100%-2rem))] rounded-loose border border-brand-neutral-200 bg-card p-0 text-ink backdrop:bg-black/60">
      <div className="flex items-center justify-between gap-4 border-b border-brand-neutral-200 p-4">
        <p className="min-w-0 truncate text-sm font-medium" title={ad.name}>{ad.name}</p>
        <button type="button" onClick={onClose} aria-label="Close" className="btn btn-sm btn-ghost"><X aria-hidden /></button>
      </div>
      <div className="flex justify-center bg-brand-neutral-100 p-6"><AdVisual ad={ad} vh={70} /></div>
    </dialog>
  );
}

const clock = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}`;

/** Plays an ad's audio right on its picture: the play button turns into a bar with pause, a scrubber and the time. */
function AudioPlayer({ src, name }: { src: string; name: string }) {
  const el = useRef<HTMLAudioElement>(null);
  const [playing, setPlaying] = useState(false);
  const [started, setStarted] = useState(false);
  const [now, setNow] = useState(0);
  const [total, setTotal] = useState(0);
  const [failed, setFailed] = useState(false);
  // Only one thing plays at a time, and it stops when this page is left (the page can stay mounted but hidden).
  useEffect(() => {
    const a = el.current;
    if (!a) return;
    let release = () => {};
    const onPlay = () => { release(); release = claimPlayback(() => a.pause()); };
    a.addEventListener("play", onPlay);
    return () => { a.removeEventListener("play", onPlay); a.pause(); release(); };
  }, []);
  const toggle = () => {
    const a = el.current;
    if (!a) return;
    if (a.paused) { setStarted(true); setFailed(false); a.play().catch(() => setFailed(true)); } else a.pause();
  };
  return (
    <>
      <audio
        ref={el} src={src} preload="none"
        onPlay={() => setPlaying(true)} onPause={() => setPlaying(false)} onEnded={() => { setPlaying(false); setNow(0); }}
        onTimeUpdate={(e) => setNow(e.currentTarget.currentTime)} onLoadedMetadata={(e) => setTotal(e.currentTarget.duration)}
        onError={() => { setFailed(true); setPlaying(false); }}
      />
      {!started && (
        <button type="button" onClick={toggle} aria-label={`Play ${name}`} className="absolute left-1/2 top-1/2 z-10 grid size-12 -translate-x-1/2 -translate-y-1/2 place-items-center rounded-round bg-black/60 text-white shadow-lg transition-colors hover:bg-black/80 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white">
          <Play aria-hidden className="size-6 translate-x-0.5 fill-current" />
        </button>
      )}
      {started && (
        <div className="absolute inset-x-2 bottom-2 z-10 flex items-center gap-2 rounded-tight bg-black/70 px-2 py-2 text-xs tabular-nums text-white">
          <button type="button" onClick={toggle} aria-label={playing ? `Pause ${name}` : `Play ${name}`} className="grid size-8 shrink-0 place-items-center rounded-round hover:bg-white/20 focus-visible:outline-2 focus-visible:outline-white">
            {playing ? <Pause aria-hidden className="size-4 fill-current" /> : <Play aria-hidden className="size-4 translate-x-0.5 fill-current" />}
          </button>
          {failed ? <span role="alert">Couldn&apos;t load this audio.</span> : (
            <>
              <input type="range" min={0} max={total || 0} step={0.1} value={Math.min(now, total || 0)} onChange={(e) => { if (el.current) el.current.currentTime = Number(e.target.value); }} aria-label="Seek" className="h-4 min-w-0 flex-1 accent-white" />
              <span>{clock(now)} / {total ? clock(total) : "-:--"}</span>
            </>
          )}
        </div>
      )}
    </>
  );
}

/** Plays an ad's video in place of its picture, with the browser's own controls. Falls back to Drive's player if the file won't stream. */
function InlineVideo({ src, name, open, onClose }: { src: string; name: string; open: string; onClose: () => void }) {
  const [failed, setFailed] = useState(false);
  return (
    <div className="absolute inset-0 z-20 bg-black">
      {failed ? (
        <div role="alert" className="flex h-full flex-col items-center justify-center gap-2 p-4 text-center text-sm text-white">
          <p>Couldn&apos;t stream this video.</p>
          <a href={open} target="_blank" rel="noreferrer" className="inline-flex items-center gap-2 underline"><ExternalLink aria-hidden className="size-4" /> Open in Drive</a>
        </div>
      ) : (
        <video src={src} controls autoPlay playsInline preload="metadata" aria-label={name} onError={() => setFailed(true)} className="size-full object-contain" />
      )}
      <button type="button" onClick={onClose} aria-label="Close video" className="absolute right-2 top-2 grid size-8 place-items-center rounded-round bg-black/60 text-white hover:bg-black/80 focus-visible:outline-2 focus-visible:outline-white"><X aria-hidden className="size-4" /></button>
    </div>
  );
}

const arrow = "absolute top-1/2 z-10 grid size-8 -translate-y-1/2 place-items-center rounded-round bg-black/60 text-white opacity-100 transition-opacity hover:bg-black/80 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white sm:opacity-0 sm:group-focus-within/visual:opacity-100 sm:group-hover/visual:opacity-100";

/**
 * An ad's creative, with what its type needs on top: a play button for video ads that have a file to play, and
 * previous / next arrows for carousels, which step through every slide. `href` makes the picture a link.
 */
export function AdVisual({ ad, href, height, max, vh, zoomable = false, anchored = false }: { /** Position the overlays (play, arrows, zoom) against the nearest positioned parent, such as the card's picture well, instead of the picture. */ anchored?: boolean; ad: Ad; href?: string; /** Fit the well: as wide as it, unless taller than `height`. */ height?: number; /** Or a fixed maximum width. */ max?: number; /** Or as large as fits in this share of the window height. */ vh?: number; /** Adds a zoom button that shows the ad large in a modal. */ zoomable?: boolean }) {
  const kind = formatKind(ad);
  const source = playSource(ad, kind);
  const list = kind === "Carousel" ? slideList(ad) : [];
  const slides = list.map((s) => s.src);
  const [i, setI] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [zoomed, setZoomed] = useState(false);
  const r = ad.width / ad.height;
  const width = vh ? `min(100%, calc(${vh}vh * ${r}))` : height ? `min(100%, ${Math.round(height * r)}px)` : max ? `${r >= 1 ? max : Math.round(max * r)}px` : "100%";
  // Starting another video or audio closes this one; so does leaving the page.
  useEffect(() => {
    if (!playing) return;
    const release = claimPlayback(() => setPlaying(false));
    return () => { release(); setPlaying(false); };
  }, [playing]);
  const step = (d: number) => setI((n) => (n + d + slides.length) % slides.length);
  // Arrow keys step through the slides in the enlarged view.
  const count = slides.length;
  useEffect(() => {
    if (!vh || count < 2) return;
    const on = (e: KeyboardEvent) => { if (e.key === "ArrowLeft") setI((n) => (n - 1 + count) % count); if (e.key === "ArrowRight") setI((n) => (n + 1) % count); };
    window.addEventListener("keydown", on);
    return () => window.removeEventListener("keydown", on);
  }, [vh, count]);
  const generated = <AdArt art={ad.art} copy={ad.copy} width={ad.width} height={ad.height} showCta composition={ad.composition} placementKey={ad.placement} imageUrl={slides.length ? undefined : ad.imageUrl} audio={kind === "Audio"} />;
  const art = slides.length ? <AdImage key={slides[i]} src={slides[i]} width={ad.width} height={ad.height} label={`Carousel slide ${list[i].label}, ${i + 1} of ${slides.length}, ${ad.name}`} fallback={generated} /> : generated;

  return (
    <div className={anchored ? "group/visual contents" : "group/visual relative"} style={anchored ? undefined : { width }}>
      <div style={anchored ? { width } : undefined} className="overflow-hidden">
        {href ? <Link href={href} aria-label={`Open ${ad.name}`} className="block focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-periwinkle-500">{art}</Link> : art}
      </div>
      {source?.kind === "audio" && <AudioPlayer src={source.embed} name={ad.name} />}
      {source?.kind === "video" && playing && <InlineVideo src={source.embed} name={ad.name} open={source.open} onClose={() => setPlaying(false)} />}
      {source && source.kind !== "audio" && !(source.kind === "video" && playing) && (
        <button type="button" onClick={() => setPlaying(true)} aria-label={`Play ${ad.name}`} className="absolute left-1/2 top-1/2 z-10 grid size-12 -translate-x-1/2 -translate-y-1/2 place-items-center rounded-round bg-black/60 text-white shadow-lg transition-colors hover:bg-black/80 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white">
          <Play aria-hidden className="size-6 translate-x-0.5 fill-current" />
        </button>
      )}
      {slides.length > 1 && (
        <>
          <button type="button" onClick={() => step(-1)} aria-label="Previous slide" className={`${arrow} left-2`}><ChevronLeft aria-hidden className="size-5" /></button>
          <button type="button" onClick={() => step(1)} aria-label="Next slide" className={`${arrow} right-2`}><ChevronRight aria-hidden className="size-5" /></button>
          <span aria-live="polite" className="pointer-events-none absolute bottom-2 right-2 rounded-tight bg-black/60 px-2 py-0 text-xs tabular-nums text-white">{vh ? `Slide ${list[i].label} · ` : ""}{i + 1} / {slides.length}</span>
        </>
      )}
      {zoomable && (
        <button type="button" onClick={() => setZoomed(true)} aria-label={`Enlarge ${ad.name}`} className="absolute right-2 top-2 z-10 grid size-8 place-items-center rounded-round bg-black/60 text-white transition-opacity hover:bg-black/80 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white sm:opacity-0 sm:group-focus-within/visual:opacity-100 sm:group-hover/visual:opacity-100">
          <ZoomIn aria-hidden className="size-4" />
        </button>
      )}
      {zoomed && <ZoomDialog ad={ad} onClose={() => setZoomed(false)} />}
      {playing && source && source.kind !== "audio" && source.kind !== "video" && <VideoDialog name={ad.name} embed={source.embed} open={source.open} onClose={() => setPlaying(false)} />}
    </div>
  );
}
