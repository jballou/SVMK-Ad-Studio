"use client";

import { useEffect, useId, useRef, useState } from "react";
import { Calendar, ChevronLeft, ChevronRight } from "lucide-react";

const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const WEEK = ["Su", "Mo", "Tu", "We", "Th", "Fr", "Sa"];
const YEARS = ["2024", "2025", "2026", "2027", "2028", "2029"];
const two = (n: number) => String(n).padStart(2, "0");

export interface LaunchValue { month: string; year: string; day: string }

/** A calendar for the launch date where the day is optional: pick a day for a full date, or "Month only" when the day isn't known. */
export function LaunchDatePicker({ label, value, onChange }: { label: string; value: LaunchValue; onChange: (v: LaunchValue) => void }) {
  const id = useId();
  const root = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);
  const now = new Date();
  const [view, setView] = useState({ y: Number(value.year) || now.getFullYear(), m: value.month ? Number(value.month) - 1 : now.getMonth() });

  useEffect(() => {
    if (!open) return;
    const away = (e: MouseEvent) => { if (!root.current?.contains(e.target as Node)) setOpen(false); };
    const esc = (e: KeyboardEvent) => { if (e.key === "Escape") setOpen(false); };
    document.addEventListener("mousedown", away);
    document.addEventListener("keydown", esc);
    return () => { document.removeEventListener("mousedown", away); document.removeEventListener("keydown", esc); };
  }, [open]);

  const shift = (d: number) => setView(({ y, m }) => { const n = y * 12 + m + d; return { y: Math.floor(n / 12), m: n % 12 }; });
  const first = new Date(view.y, view.m, 1).getDay();
  const days = new Date(view.y, view.m + 1, 0).getDate();
  const selected = value.month && value.year && Number(value.year) === view.y && Number(value.month) === view.m + 1 ? Number(value.day) || 0 : 0;
  const monthSelected = value.month && Number(value.year) === view.y && Number(value.month) === view.m + 1;
  const pick = (day: string) => { onChange({ month: two(view.m + 1), year: String(view.y), day }); if (day) setOpen(false); };
  const text = value.month && value.year ? (value.day ? `${MONTHS[Number(value.month) - 1].slice(0, 3)} ${Number(value.day)}, ${value.year}` : `${MONTHS[Number(value.month) - 1]} ${value.year}`) : "Select…";

  return (
    <div ref={root} className="grid gap-2 sm:grid-cols-[11rem_minmax(0,1fr)] sm:gap-x-4">
      <label htmlFor={id} className="flex flex-col justify-center text-sm font-medium text-ink sm:min-h-10">{label}<span className="text-xs font-normal text-muted">Day is optional</span></label>
      <div className="relative min-w-0">
      <button id={id} type="button" aria-haspopup="dialog" aria-expanded={open} onClick={() => setOpen((o) => !o)} className="flex h-10 w-full items-center justify-between rounded-tight border border-line bg-white px-4 text-left text-sm text-ink focus-visible:border-brand focus-visible:outline-2 focus-visible:outline-brand/30">
        <span className={value.month ? "" : "text-n-500"}>{text}</span>
        <Calendar aria-hidden className="size-4 text-n-500" />
      </button>
      {open && (
        <div role="dialog" aria-label={`${label} calendar`} className="absolute left-0 top-full z-20 mt-0 w-72 space-y-4 rounded-loose border border-line bg-white p-4 shadow-lg">
          <div className="flex items-center justify-between gap-2">
            <button type="button" onClick={() => shift(-1)} aria-label="Previous month" className="btn btn-sm btn-ghost"><ChevronLeft aria-hidden className="size-4" /></button>
            <div className="flex items-center gap-2">
              <select aria-label="Month" value={view.m} onChange={(e) => setView((v) => ({ ...v, m: Number(e.target.value) }))} className="h-8 rounded-tight border border-line bg-white px-2 text-sm">{MONTHS.map((m, i) => <option key={m} value={i}>{m}</option>)}</select>
              <select aria-label="Year" value={view.y} onChange={(e) => setView((v) => ({ ...v, y: Number(e.target.value) }))} className="h-8 rounded-tight border border-line bg-white px-2 text-sm">{YEARS.map((y) => <option key={y}>{y}</option>)}</select>
            </div>
            <button type="button" onClick={() => shift(1)} aria-label="Next month" className="btn btn-sm btn-ghost"><ChevronRight aria-hidden className="size-4" /></button>
          </div>
          <div role="grid" aria-label={`${MONTHS[view.m]} ${view.y}`} className="grid grid-cols-7 gap-0 text-center text-sm">
            {WEEK.map((w) => <span key={w} className="py-2 text-xs text-muted">{w}</span>)}
            {Array.from({ length: first }, (_, i) => <span key={`b${i}`} />)}
            {Array.from({ length: days }, (_, i) => i + 1).map((d) => (
              <button key={d} type="button" aria-pressed={selected === d} onClick={() => pick(two(d))} className={`h-8 rounded-tight tabular-nums ${selected === d ? "bg-brand font-medium text-white" : "hover:bg-n-150"}`}>{d}</button>
            ))}
          </div>
          <div className="flex items-center justify-between border-t border-line pt-4">
            <button type="button" onClick={() => pick("")} aria-pressed={!!monthSelected && !selected} className={`btn btn-sm ${monthSelected && !selected ? "btn-primary" : "btn-secondary"}`}>Month only</button>
            <button type="button" onClick={() => { onChange({ month: "", year: value.year, day: "" }); setOpen(false); }} className="btn btn-sm btn-ghost">Clear</button>
          </div>
        </div>
      )}
      </div>
    </div>
  );
}
