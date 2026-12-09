"use client";

import { useState } from "react";
import { selectCls } from "@/components/gallery/AdFilters";
import type { Quarter } from "@/lib/analytics/range";

export interface DateRange { from: string; to: string }

/** Date range: All time, a quick button per recent quarter, or a custom from/to. Calls `onChange` with the range, or null for all time. */
export function DateRangeFilter({ value, quarters, onChange, label = "Date range", allowAll = true }: { value?: DateRange | null; quarters: Quarter[]; onChange: (r: DateRange | null) => void; label?: string; /** Offer "All time". */ allowAll?: boolean }) {
  const quarter = value ? quarters.find((q) => q.from === value.from && q.to === value.to) : undefined;
  const [custom, setCustom] = useState(!!value && !quarter);
  const [draft, setDraft] = useState<DateRange>({ from: value?.from ?? "", to: value?.to ?? "" });
  const bad = !!draft.from && !!draft.to && draft.from > draft.to;
  const edit = (patch: Partial<DateRange>) => {
    const next = { ...draft, ...patch };
    setDraft(next);
    if (next.from && next.to && next.from <= next.to) onChange(next);
  };
  const all = allowAll && !value && !custom;
  return (
    <div className="space-y-2">
      <p className="text-xs font-medium text-brand-neutral-650">{label}</p>
      <div className="flex flex-wrap items-center gap-2">
        {allowAll && <button type="button" className="chip" aria-pressed={all} onClick={() => { setCustom(false); onChange(null); }}>All time</button>}
        {quarters.map((q) => (
          <button key={q.key} type="button" className="chip" aria-pressed={quarter?.key === q.key && !custom} onClick={() => { setCustom(false); setDraft({ from: q.from, to: q.to }); onChange({ from: q.from, to: q.to }); }}>{q.label}</button>
        ))}
        <button type="button" className="chip" aria-pressed={custom} onClick={() => setCustom(true)}>Custom</button>
        {custom && (
          <span className="flex flex-wrap items-center gap-2">
            <label className="sr-only" htmlFor="range-from">From</label>
            <input id="range-from" type="date" value={draft.from} max={draft.to || undefined} onChange={(e) => edit({ from: e.target.value })} className={`${selectCls} !w-40`} />
            <span aria-hidden className="text-sm text-muted">to</span>
            <label className="sr-only" htmlFor="range-to">To</label>
            <input id="range-to" type="date" value={draft.to} min={draft.from || undefined} onChange={(e) => edit({ to: e.target.value })} className={`${selectCls} !w-40`} />
          </span>
        )}
      </div>
      {bad && <p role="alert" className="text-xs text-brand-red-500">The end date is before the start date.</p>}
    </div>
  );
}
