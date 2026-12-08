"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { FileText } from "lucide-react";
import { DateRangeFilter, type DateRange } from "@/components/ui/DateRangeFilter";
import type { Quarter } from "@/lib/analytics/range";

export interface ReportChoice { value: string; label: string }
export interface ReportSelection { range: DateRange | null; media: string; platforms: string[]; funnel: string }

/** The four choices a report is built from: date range, creative type, platforms and funnel stage. Generating puts them in the URL, so a report can be bookmarked or shared. */
export function ReportForm({ initial, quarters, media, platforms, funnels }: { initial: ReportSelection; quarters: Quarter[]; media: ReportChoice[]; platforms: ReportChoice[]; funnels: ReportChoice[] }) {
  const router = useRouter();
  const [sel, setSel] = useState<ReportSelection>(initial);
  const togglePlatform = (v: string) => setSel((s) => ({ ...s, platforms: s.platforms.includes(v) ? s.platforms.filter((p) => p !== v) : [...s.platforms, v] }));
  const generate = () => {
    if (!sel.range) return;
    const p = new URLSearchParams({ from: sel.range.from, to: sel.range.to });
    if (sel.media) p.set("media", sel.media);
    if (sel.platforms.length) p.set("platform", sel.platforms.join(","));
    if (sel.funnel) p.set("funnel", sel.funnel);
    router.push(`/report?${p}`);
  };
  const single = (label: string, options: ReportChoice[], value: string, set: (v: string) => void) => (
    <div className="space-y-2">
      <p className="text-xs font-medium text-brand-neutral-650">{label}</p>
      <div role="group" aria-label={label} className="flex flex-wrap gap-2">
        {[{ value: "", label: "All" }, ...options].map((o) => <button key={o.value} type="button" className="chip" aria-pressed={value === o.value} onClick={() => set(o.value)}>{o.label}</button>)}
      </div>
    </div>
  );
  return (
    <form onSubmit={(e) => { e.preventDefault(); generate(); }} className="card space-y-6 p-6 print:hidden">
      <DateRangeFilter value={sel.range} quarters={quarters} allowAll={false} onChange={(range) => setSel((s) => ({ ...s, range }))} />
      {single("Creative type", media, sel.media, (v) => setSel((s) => ({ ...s, media: v })))}
      <div className="space-y-2">
        <p className="text-xs font-medium text-brand-neutral-650">Platforms</p>
        <div role="group" aria-label="Platforms" className="flex flex-wrap gap-2">
          <button type="button" className="chip" aria-pressed={sel.platforms.length === 0} onClick={() => setSel((s) => ({ ...s, platforms: [] }))}>All</button>
          {platforms.map((o) => <button key={o.value} type="button" className="chip" aria-pressed={sel.platforms.includes(o.value)} onClick={() => togglePlatform(o.value)}>{o.label}</button>)}
        </div>
      </div>
      {single("Funnel stage", funnels, sel.funnel, (v) => setSel((s) => ({ ...s, funnel: v })))}
      <div className="flex flex-wrap items-center gap-4 border-t border-line pt-4">
        <button type="submit" disabled={!sel.range} className="btn btn-md btn-primary"><FileText aria-hidden /> Generate report</button>
        {!sel.range && <p className="text-sm text-muted">Pick a date range to generate a report.</p>}
      </div>
    </form>
  );
}
