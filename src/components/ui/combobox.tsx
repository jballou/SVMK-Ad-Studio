"use client";

import { useEffect, useId, useMemo, useRef, useState } from "react";

export interface ComboOption { value: string; /** Labels the option can be filtered by (a funnel stage, a year). */ tags?: string[] }

/**
 * A text field with its suggestions listed underneath, filtered as you type. When options carry tags, they become
 * filter chips above the list (with counts for the current search). Free text is allowed; picking an option fills it in.
 */
export function Combobox({ value, onChange, options, placeholder, className, id }: { value: string; onChange: (v: string) => void; options: ComboOption[]; placeholder?: string; className?: string; id?: string }) {
  const list = useId();
  const root = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);
  const [at, setAt] = useState(-1);
  const [tag, setTag] = useState("");
  const q = value.trim().toLowerCase();

  const matching = useMemo(() => options.filter((o) => !q || o.value.toLowerCase().includes(q)), [options, q]);
  // Chip counts follow the search, so a chip never promises something the list can't show.
  const chips = useMemo(() => {
    const n = new Map<string, number>();
    for (const o of matching) for (const t of o.tags ?? []) n.set(t, (n.get(t) ?? 0) + 1);
    return [...n].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).slice(0, 10);
  }, [matching]);
  const shown = (tag ? matching.filter((o) => o.tags?.includes(tag)) : matching).slice(0, 50);
  const exact = options.some((o) => o.value.toLowerCase() === q);

  useEffect(() => {
    if (!open) return;
    const away = (e: MouseEvent) => { if (!root.current?.contains(e.target as Node)) setOpen(false); };
    document.addEventListener("mousedown", away);
    return () => document.removeEventListener("mousedown", away);
  }, [open]);

  const choose = (o: string) => { onChange(o); setOpen(false); setAt(-1); };
  const key = (e: React.KeyboardEvent) => {
    if (e.key === "ArrowDown") { e.preventDefault(); setOpen(true); setAt((i) => Math.min(i + 1, shown.length - 1)); }
    else if (e.key === "ArrowUp") { e.preventDefault(); setAt((i) => Math.max(i - 1, 0)); }
    else if (e.key === "Enter" && open && at >= 0 && shown[at]) { e.preventDefault(); choose(shown[at].value); }
    else if (e.key === "Escape") setOpen(false);
  };

  return (
    <div ref={root} className="relative">
      <input id={id} role="combobox" aria-expanded={open} aria-controls={list} aria-autocomplete="list" autoComplete="off" value={value} placeholder={placeholder} className={className}
        onChange={(e) => { onChange(e.target.value); setOpen(true); setAt(-1); }} onFocus={() => setOpen(true)} onKeyDown={key} />
      {open && (
        <div className="absolute left-0 right-0 top-full z-20 mt-0 overflow-hidden rounded-loose border border-line bg-white shadow-lg">
          {chips.length > 0 && (
            <div role="group" aria-label="Filter campaigns" className="flex flex-wrap gap-2 border-b border-line p-2">
              <button type="button" aria-pressed={!tag} onMouseDown={(e) => { e.preventDefault(); setTag(""); setAt(-1); }} className={`btn btn-sm ${!tag ? "btn-primary" : "btn-ghost"}`}>All {matching.length}</button>
              {chips.map(([t, n]) => (
                <button key={t} type="button" aria-pressed={tag === t} onMouseDown={(e) => { e.preventDefault(); setTag(tag === t ? "" : t); setAt(-1); }} className={`btn btn-sm ${tag === t ? "btn-primary" : "btn-ghost"}`}>{t} {n}</button>
              ))}
            </div>
          )}
          <ul id={list} role="listbox" className="max-h-64 overflow-y-auto py-2">
            {shown.map((o, i) => (
              <li key={o.value} role="option" aria-selected={i === at} onMouseDown={(e) => { e.preventDefault(); choose(o.value); }} onMouseEnter={() => setAt(i)} className={`flex cursor-pointer items-center justify-between gap-4 px-4 py-2 text-sm text-ink ${i === at ? "bg-n-150" : ""}`}>
                <span className="min-w-0 truncate">{o.value}</span>
                {o.tags && o.tags.length > 0 && <span className="shrink-0 text-xs text-muted">{o.tags.join(" · ")}</span>}
              </li>
            ))}
            {shown.length === 0 && !q && <li role="presentation" className="px-4 py-2 text-xs text-muted">No campaigns here yet. Type a name to add one.</li>}
            {q && !exact && <li role="presentation" className={`px-4 py-2 text-xs text-muted ${shown.length ? "border-t border-line" : ""}`}>{shown.length ? "Or keep typing" : "No match"}: “{value.trim()}” will be added as a new campaign.</li>}
          </ul>
        </div>
      )}
    </div>
  );
}
