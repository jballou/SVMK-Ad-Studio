"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Pause, Play, X } from "lucide-react";
import { claimPlayback } from "@/lib/ads/playback";
import { activeCaption, type Caption } from "@/lib/ads/captions";

const clock = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}`;
const CELL = 6; // one dot, in pixels
// Left to right across the panel: yellow, through green in the middle, to purple.
const STOPS: [number, number, number][] = [[226, 191, 54], [8, 155, 94], [112, 104, 235]]; // yellow-400, green-500, periwinkle-500
const ramp = (p: number) => {
  const x = Math.min(0.9999, Math.max(0, p)) * (STOPS.length - 1), i = Math.floor(x), f = x - i;
  return STOPS[i].map((c, k) => Math.round(c + (STOPS[i + 1][k] - c) * f)) as [number, number, number];
};

interface Spark { x: number; y: number; vy: number; life: number; c: [number, number, number] }

/** Dots that rise with the sound, drawn on a canvas that fills the panel. `read` fills the level of each column, 0 to 1. */
function Dots({ read, active }: { read: (levels: Float32Array) => void; active: boolean }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const live = useRef({ read, active });
  useEffect(() => { live.current = { read, active }; });
  useEffect(() => {
    const cv = ref.current;
    const ctx = cv?.getContext("2d");
    if (!cv || !ctx) return;
    const calm = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const sparks: Spark[] = [];
    let levels = new Float32Array(0), smooth = new Float32Array(0), w = 0, h = 0, raf = 0;
    const size = () => {
      const r = cv.getBoundingClientRect(), d = window.devicePixelRatio || 1;
      w = r.width; h = r.height;
      cv.width = Math.round(w * d); cv.height = Math.round(h * d);
      ctx.setTransform(d, 0, 0, d, 0, 0);
      const n = Math.max(1, Math.floor(w / CELL));
      levels = new Float32Array(n); smooth = new Float32Array(n);
    };
    size();
    const ro = new ResizeObserver(size);
    ro.observe(cv);
    const frame = () => {
      raf = requestAnimationFrame(frame);
      const n = levels.length;
      if (live.current.active) live.current.read(levels); else levels.fill(0);
      ctx.clearRect(0, 0, w, h);
      const rows = Math.floor(h / CELL);
      for (let i = 0; i < n; i++) {
        // Rise quickly, fall slowly.
        smooth[i] += (levels[i] - smooth[i]) * (levels[i] > smooth[i] ? 0.5 : calm ? 0.05 : 0.12);
        const [r, g, b] = ramp(i / (n - 1));
        const lit = Math.round(smooth[i] * rows * 0.9);
        const x = i * CELL + CELL / 2;
        // Every column keeps a faint baseline dot, like the idle line in the reference.
        ctx.fillStyle = `rgba(${r},${g},${b},0.35)`;
        ctx.fillRect(x - 1, h - 3, 2, 2);
        for (let k = 0; k < lit; k++) {
          const a = 1 - (k / Math.max(lit, 1)) * 0.75;
          ctx.fillStyle = `rgba(${r},${g},${b},${a.toFixed(2)})`;
          ctx.fillRect(x - 1.5, h - (k + 1) * CELL - 1, 3, 3);
        }
        if (!calm && lit > 3 && Math.random() < 0.02 * smooth[i]) sparks.push({ x, y: h - lit * CELL, vy: 0.4 + Math.random() * 1.2, life: 1, c: [r, g, b] });
      }
      for (let s = sparks.length - 1; s >= 0; s--) {
        const p = sparks[s];
        p.y -= p.vy; p.life -= 0.02;
        if (p.life <= 0) { sparks.splice(s, 1); continue; }
        ctx.fillStyle = `rgba(${p.c[0]},${p.c[1]},${p.c[2]},${p.life.toFixed(2)})`;
        ctx.fillRect(p.x - 1.5, p.y, 3, 3);
      }
    };
    frame();
    return () => { cancelAnimationFrame(raf); ro.disconnect(); };
  }, []);
  return <canvas ref={ref} aria-hidden className="absolute inset-x-0 bottom-0 h-3/5 w-full" />;
}

type Words = { state: "loading" } | { state: "none" } | { state: "ready"; captions: Caption[] };

/**
 * Plays an ad's audio on a dark panel over its picture: a spectrum of dots that moves with the sound, the words being
 * spoken when a transcript is available, and a play button, scrubber and time. Closing it returns to the picture.
 */
export function AudioPlayer({ src, name, transcript }: { src: string; name: string; transcript?: string }) {
  const el = useRef<HTMLAudioElement>(null);
  const analyser = useRef<AnalyserNode | null>(null);
  const audioCtx = useRef<AudioContext | null>(null);
  const bins = useRef<Uint8Array<ArrayBuffer> | null>(null);
  const [playing, setPlaying] = useState(false);
  const [open, setOpen] = useState(false);
  const [now, setNow] = useState(0);
  const [total, setTotal] = useState(0);
  const [failed, setFailed] = useState(false);
  const [words, setWords] = useState<Words>(transcript ? { state: "loading" } : { state: "none" });
  const asked = useRef(false);

  // Only one thing plays at a time, and it stops when this page is left (the page can stay mounted but hidden).
  useEffect(() => {
    const a = el.current;
    if (!a) return;
    let release = () => {};
    const onPlay = () => { release(); release = claimPlayback(() => a.pause()); };
    a.addEventListener("play", onPlay);
    return () => { a.removeEventListener("play", onPlay); a.pause(); release(); };
  }, []);

  const loadWords = useCallback(() => {
    if (asked.current || !transcript) return;
    asked.current = true;
    fetch(transcript).then((r) => (r.ok ? r.json() : null)).then((v: { captions?: Caption[] | null } | null) => {
      setWords(v?.captions?.length ? { state: "ready", captions: v.captions } : { state: "none" });
    }).catch(() => setWords({ state: "none" }));
  }, [transcript]);

  // Captions are fetched as soon as the player is on the page, not at play, so they're usually ready (the server also prepares them ahead of time).
  useEffect(() => { loadWords(); }, [loadWords]);

  // The spectrum reads the real sound when the file is ours (the browser only allows that for same-origin files);
  // for a file from elsewhere it moves to a steady shimmer instead, so the sound itself is never muted.
  const wire = () => {
    const a = el.current;
    if (!a || analyser.current || !src.startsWith("/")) return;
    try {
      const ctx = new AudioContext();
      const an = ctx.createAnalyser();
      an.fftSize = 512; an.smoothingTimeConstant = 0.75;
      ctx.createMediaElementSource(a).connect(an);
      an.connect(ctx.destination);
      audioCtx.current = ctx; analyser.current = an; bins.current = new Uint8Array(an.frequencyBinCount);
    } catch { /* keep the shimmer */ }
  };
  const read = useCallback((levels: Float32Array) => {
    const n = levels.length, an = analyser.current, b = bins.current;
    if (an && b) {
      an.getByteFrequencyData(b);
      // Loudest in the middle, spreading outward: distance from the centre picks the pitch.
      const usable = Math.floor(b.length * 0.7);
      for (let i = 0; i < n; i++) {
        const d = Math.abs(i - (n - 1) / 2) / ((n - 1) / 2);
        const v = b[Math.min(usable - 1, Math.floor(Math.pow(d, 1.6) * usable))] / 255;
        levels[i] = Math.pow(v, 1.5) * (1 - d * 0.35);
      }
    } else {
      const t = performance.now() / 400;
      for (let i = 0; i < n; i++) { const d = Math.abs(i - (n - 1) / 2) / ((n - 1) / 2); levels[i] = Math.max(0, (0.5 + 0.5 * Math.sin(t + i * 0.4)) * (1 - d) * 0.6); }
    }
  }, []);

  const toggle = () => {
    const a = el.current;
    if (!a) return;
    if (a.paused) {
      setOpen(true); setFailed(false); loadWords(); wire();
      void audioCtx.current?.resume();
      a.play().catch(() => setFailed(true));
    } else a.pause();
  };
  const close = () => { el.current?.pause(); if (el.current) el.current.currentTime = 0; setOpen(false); setNow(0); };

  const caps = words.state === "ready" ? words.captions : [];
  const at = activeCaption(caps, now);
  const line = at >= 0 && now <= caps[at].end + 1.5 ? caps[at].text : "";
  const next = at >= 0 ? caps[at + 1]?.text : caps[0]?.text;
  const status = failed ? "Couldn't load this audio." : words.state === "loading" ? "Listening…" : transcript ? "Captions unavailable." : "";

  return (
    <>
      <audio
        ref={el} src={src} preload="none"
        onPlay={() => setPlaying(true)} onPause={() => setPlaying(false)} onEnded={() => { setPlaying(false); setNow(0); }}
        onTimeUpdate={(e) => setNow(e.currentTarget.currentTime)} onLoadedMetadata={(e) => setTotal(e.currentTarget.duration)}
        onError={() => { setFailed(true); setPlaying(false); }}
      />
      {!open && (
        <button type="button" onClick={toggle} aria-label={`Play ${name}`} className="absolute left-1/2 top-1/2 z-10 grid size-12 -translate-x-1/2 -translate-y-1/2 place-items-center rounded-round bg-black/60 text-white shadow-lg transition-colors hover:bg-black/80 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white">
          <Play aria-hidden className="size-6 translate-x-0.5 fill-current" />
        </button>
      )}
      {open && (
        <div role="group" aria-label={`Audio player: ${name}`} className="absolute inset-0 z-20 flex flex-col overflow-hidden rounded-loose bg-[#1b1b1d] text-white">
          <Dots read={read} active={playing} />
          <div className="relative flex min-h-0 flex-1 flex-col justify-start gap-2 overflow-hidden p-4" aria-live="off">
            {failed ? <p role="alert" className="text-sm">Couldn&apos;t load this audio.</p> : line ? (
              <p className="text-base font-medium leading-snug text-white">{line}</p>
            ) : (
              <p className="text-base leading-snug text-white/50">{status || (words.state === "ready" && !playing ? "Paused" : "")}</p>
            )}
            {next && !failed && <p className="line-clamp-2 text-sm leading-snug text-white/35">{next === line ? "" : next}</p>}
          </div>
          <div className="relative flex items-center gap-2 p-2 text-xs tabular-nums">
            <button type="button" onClick={toggle} aria-label={playing ? `Pause ${name}` : `Play ${name}`} className="grid size-9 shrink-0 place-items-center rounded-round bg-white/15 hover:bg-white/25 focus-visible:outline-2 focus-visible:outline-white">
              {playing ? <Pause aria-hidden className="size-4 fill-current" /> : <Play aria-hidden className="size-4 translate-x-0.5 fill-current" />}
            </button>
            <input type="range" min={0} max={total || 0} step={0.1} value={Math.min(now, total || 0)} onChange={(e) => { if (el.current) el.current.currentTime = Number(e.target.value); }} aria-label="Seek" className="h-4 min-w-0 flex-1 accent-white" />
            <span className="shrink-0">{clock(now)} / {total ? clock(total) : "-:--"}</span>
            <button type="button" onClick={close} aria-label="Close audio player" className="grid size-9 shrink-0 place-items-center rounded-round bg-white/15 hover:bg-white/25 focus-visible:outline-2 focus-visible:outline-white"><X aria-hidden className="size-4" /></button>
          </div>
        </div>
      )}
    </>
  );
}
