"use client";

import type { LucideIcon } from "lucide-react";
import { useLayoutEffect, useRef, useState, type ReactNode } from "react";

/** The icon and name that sit inside a filter field, before its value. */
export function FilterTag({ icon: Icon, label }: { icon: LucideIcon; label: string }) {
  return <><Icon aria-hidden className="size-4 shrink-0 text-n-700" /><span className="shrink-0 text-n-650">{label}</span></>;
}

/** A native select with its icon and name inside the field ("Status  All"), in place of a label above it. */
export function FilterSelect({ icon, label, value, onChange, className = "", children }: { icon: LucideIcon; label: string; value: string; onChange: (v: string) => void; className?: string; children: ReactNode }) {
  const tag = useRef<HTMLSpanElement>(null);
  const [pad, setPad] = useState(120);
  useLayoutEffect(() => {
    const el = tag.current;
    if (!el) return;
    const measure = () => setPad(Math.ceil(el.offsetWidth) + 16 + 8);
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, [label]);
  return (
    <div className="relative">
      <span ref={tag} className="pointer-events-none absolute left-4 top-1/2 flex -translate-y-1/2 items-center gap-2 text-sm"><FilterTag icon={icon} label={label} /></span>
      <select aria-label={label} value={value} onChange={(e) => onChange(e.target.value)} style={{ paddingLeft: pad }} className={`field ${className}`}>{children}</select>
    </div>
  );
}
