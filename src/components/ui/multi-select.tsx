"use client";

import { Check, ChevronDown } from "lucide-react";
import type { LucideIcon } from "lucide-react";
import { useEffect, useId, useRef, useState } from "react";
import { FilterTag } from "@/components/ui/filter-select";

export interface MultiOption { value: string; label: string }

/** A dropdown that takes several choices, shown as tags in the field. `value` is the picked values joined by commas ("" = all). */
export function MultiSelect({ value, onChange, options, placeholder = "All", label, icon }: { value: string; onChange: (v: string) => void; options: MultiOption[]; placeholder?: string; label: string; /** Shown inside the field with the label, in place of a label above it. */ icon?: LucideIcon }) {
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const list = useId();
  const picked = value ? value.split(",") : [];
  const labelOf = (v: string) => options.find((o) => o.value === v)?.label ?? v;
  const toggle = (v: string) => onChange((picked.includes(v) ? picked.filter((p) => p !== v) : [...picked, v]).join(","));

  useEffect(() => {
    if (!open) return;
    const away = (e: MouseEvent) => { if (!root.current?.contains(e.target as Node)) setOpen(false); };
    const esc = (e: KeyboardEvent) => { if (e.key === "Escape") setOpen(false); };
    document.addEventListener("mousedown", away);
    document.addEventListener("keydown", esc);
    return () => { document.removeEventListener("mousedown", away); document.removeEventListener("keydown", esc); };
  }, [open]);

  return (
    <div ref={root} className="relative">
      <button type="button" aria-label={label} aria-haspopup="listbox" aria-expanded={open} aria-controls={list} onClick={() => setOpen((o) => !o)} className="field flex items-center gap-2 text-left">
        <span className="flex min-w-0 flex-1 items-center gap-2 overflow-hidden">
          {icon && <FilterTag icon={icon} label={label} />}
          {picked.length === 0 ? <span className="text-ink">{placeholder}</span> : picked.map((v) => <span key={v} className="shrink-0 rounded-round bg-n-150 px-2 text-xs font-medium leading-5 text-ink">{labelOf(v)}</span>)}
        </span>
        <ChevronDown aria-hidden className="size-4 shrink-0 text-n-700" />
      </button>
      {open && (
        <ul id={list} role="listbox" aria-multiselectable aria-label={label} className="absolute left-0 top-full z-30 mt-2 max-h-72 min-w-full overflow-auto rounded-tight border border-line bg-card p-2 shadow-lg">
          {options.map((o) => {
            const on = picked.includes(o.value);
            return (
              <li key={o.value} role="option" aria-selected={on} tabIndex={0} onClick={() => toggle(o.value)} onKeyDown={(e) => { if (e.key === " " || e.key === "Enter") { e.preventDefault(); toggle(o.value); } }} className="flex h-8 cursor-pointer items-center gap-2 whitespace-nowrap rounded-tight px-2 text-sm text-ink hover:bg-n-150 focus-visible:bg-n-150">
                <span className={`flex size-4 items-center justify-center rounded-tight border ${on ? "border-brand bg-brand text-n-50" : "border-control"}`}>{on && <Check aria-hidden className="size-3" />}</span>
                {o.label}
              </li>
            );
          })}
          {picked.length > 0 && <li><button type="button" onClick={() => onChange("")} className="mt-2 h-8 w-full rounded-tight border-t border-line px-2 text-left text-xs text-n-700 hover:bg-n-150">Clear selection</button></li>}
        </ul>
      )}
    </div>
  );
}
