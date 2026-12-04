"use client";

import { useEffect, useState } from "react";

function Seg({ label, value, options, onChange }: { label: string; value: string; options: string[]; onChange: (v: string) => void }) {
  return (
    <div className="flex items-center gap-2">
      <span className="text-xs text-muted">{label}</span>
      <div role="group" aria-label={label} className="inline-flex overflow-hidden rounded-tight border border-line bg-white">
        {["All", ...options].map((o) => (
          <button key={o} type="button" aria-pressed={value === o} onClick={() => onChange(o)} className={`h-8 px-4 text-sm ${value === o ? "bg-ink text-white" : "text-ink hover:bg-n-100"}`}>{o}</button>
        ))}
      </div>
    </div>
  );
}

/** Narrows the winner cards by format and length. The cards are server-rendered, so this just shows and hides them. */
export function Filters({ formats, lengths, rootId }: { formats: string[]; lengths: string[]; rootId: string }) {
  const [fmt, setFmt] = useState("All");
  const [len, setLen] = useState("All");
  useEffect(() => {
    const root = document.getElementById(rootId);
    if (!root) return;
    const active = fmt !== "All" || len !== "All";
    root.querySelectorAll<HTMLElement>("[data-card]").forEach((c) => {
      const ok = (fmt === "All" || c.dataset.fmt === fmt) && (len === "All" || c.dataset.len === len);
      c.style.display = ok ? "" : "none";
    });
    root.querySelectorAll<HTMLElement>("[data-stage]").forEach((s) => {
      const any = [...s.querySelectorAll<HTMLElement>("[data-card]")].some((c) => c.style.display !== "none");
      s.style.display = !active || any ? "" : "none";
    });
    root.querySelectorAll<HTMLElement>("[data-platform]").forEach((p) => {
      const any = [...p.querySelectorAll<HTMLElement>("[data-card]")].some((c) => c.style.display !== "none");
      p.style.display = !active || any ? "" : "none";
    });
  }, [fmt, len, rootId]);
  if (formats.length < 2 && lengths.length === 0) return null;
  return (
    <div role="group" aria-label="Filter winners" className="sticky top-0 z-20 -mx-6 mb-6 flex flex-wrap items-center gap-x-6 gap-y-2 border-b border-line bg-paper px-6 py-2">
      {formats.length > 1 && <Seg label="Show" value={fmt} options={formats} onChange={setFmt} />}
      {lengths.length > 0 && <Seg label="Length" value={len} options={lengths} onChange={setLen} />}
    </div>
  );
}
