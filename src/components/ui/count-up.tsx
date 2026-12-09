"use client";

import { useEffect, useRef } from "react";
import { fmtCompact, fmtInt } from "@/lib/format";

const FORMAT = { int: fmtInt, compact: fmtCompact, percent: (n: number) => `${Math.round(n)}%` } as const;

/**
 * A number that counts up from 0 once when it appears. The final value is in the markup, so it is what search,
 * print and people who prefer reduced motion get; the count only animates the visible text.
 */
export function CountUp({ to, format = "int", ms = 900 }: { to: number; format?: keyof typeof FORMAT; ms?: number }) {
  const ref = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const fmt = FORMAT[format];
    let raf = 0;
    const t0 = performance.now();
    const step = (t: number) => {
      const p = Math.min(1, (t - t0) / ms);
      el.textContent = fmt(to * (1 - Math.pow(1 - p, 4)));
      if (p < 1) raf = requestAnimationFrame(step);
    };
    el.textContent = fmt(0);
    raf = requestAnimationFrame(step);
    return () => { cancelAnimationFrame(raf); el.textContent = fmt(to); };
  }, [to, format, ms]);
  return <span ref={ref}>{FORMAT[format](to)}</span>;
}
