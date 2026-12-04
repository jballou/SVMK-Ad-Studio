"use client";

import { useEffect, useId, useMemo, useRef, useState } from "react";
import { X } from "lucide-react";
import { keywordList, searchTags, type ContentTag } from "@/lib/content-tags/parse";

const control = "h-10 w-full rounded-tight border border-line bg-white px-4 text-sm text-ink placeholder:text-n-500 focus-visible:border-brand";

/**
 * Picks a content tag by searching the messaging library as you type (by number, topic, description or keyword).
 * The chosen tag's number is the value, and its keywords are shown as the words the ad has to use. A bare number
 * that isn't in the library is still accepted, with a note.
 */
export function ContentTagPicker({ id, value, onChange, tags }: { id?: string; value: string; onChange: (v: string) => void; tags: ContentTag[] }) {
  const list = useId();
  const root = useRef<HTMLDivElement>(null);
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState(false);
  const [at, setAt] = useState(0);
  const chosen = tags.find((t) => t.id === value);
  const results = useMemo(() => searchTags(tags, query, 8), [tags, query]);

  useEffect(() => {
    if (!open) return;
    const away = (e: MouseEvent) => { if (!root.current?.contains(e.target as Node)) setOpen(false); };
    document.addEventListener("mousedown", away);
    return () => document.removeEventListener("mousedown", away);
  }, [open]);

  const pick = (t: ContentTag) => { onChange(t.id); setQuery(""); setOpen(false); };
  const key = (e: React.KeyboardEvent) => {
    if (e.key === "ArrowDown") { e.preventDefault(); setOpen(true); setAt((i) => Math.min(i + 1, results.length - 1)); }
    else if (e.key === "ArrowUp") { e.preventDefault(); setAt((i) => Math.max(i - 1, 0)); }
    else if (e.key === "Enter" && open && results[at]) { e.preventDefault(); pick(results[at]); }
    else if (e.key === "Escape") setOpen(false);
  };

  if (chosen) {
    return (
      <div className="rounded-tight border border-line bg-n-100 p-4">
        <div className="flex items-start justify-between gap-4">
          <p className="min-w-0 text-sm text-ink"><b className="tabular-nums">{chosen.id}</b> · <span className="font-medium">{chosen.topic}</span><span className="ml-2 text-xs text-muted">{chosen.type}</span></p>
          <button type="button" onClick={() => onChange("")} aria-label="Remove content tag" className="grid size-8 shrink-0 place-items-center rounded-round hover:bg-n-150"><X aria-hidden className="size-4" /></button>
        </div>
        {chosen.description && <p className="mt-2 text-xs text-muted">{chosen.description}</p>}
        {keywordList(chosen).length > 0 && (
          <p className="mt-4 flex flex-wrap items-center gap-2 text-xs text-muted">Keywords the ad must use:
            {keywordList(chosen).map((k) => <span key={k} className="rounded-round bg-white px-2 font-medium text-ink">{k}</span>)}
          </p>
        )}
      </div>
    );
  }
  const typedNumber = /^\d+$/.test(query.trim()) ? query.trim() : "";
  return (
    <div ref={root} className="relative">
      <input id={id} role="combobox" aria-expanded={open} aria-controls={list} aria-autocomplete="list" autoComplete="off" value={query} placeholder="Search by topic, keyword or number" className={control}
        onChange={(e) => { setQuery(e.target.value); setOpen(true); setAt(0); }} onFocus={() => setOpen(true)} onKeyDown={key} />
      {open && (
        <ul id={list} role="listbox" className="absolute left-0 right-0 top-full z-20 mt-0 max-h-80 overflow-y-auto rounded-tight border border-line bg-white py-2 shadow-lg">
          {results.map((t, i) => (
            <li key={t.id} role="option" aria-selected={i === at} onMouseDown={(e) => { e.preventDefault(); pick(t); }} onMouseEnter={() => setAt(i)} className={`cursor-pointer px-4 py-2 text-sm ${i === at ? "bg-n-150" : ""}`}>
              <span className="flex items-baseline justify-between gap-4"><span className="min-w-0 truncate text-ink"><b className="tabular-nums">{t.id}</b> · {t.topic}</span><span className="shrink-0 text-xs text-muted">{t.type}</span></span>
              {t.keywords && <span className="block truncate text-xs text-muted">{t.keywords}</span>}
            </li>
          ))}
          {results.length === 0 && <li role="presentation" className="px-4 py-2 text-xs text-muted">{tags.length ? "No content tag matches." : "No content tags yet. Sync them under Settings → Content tags."}</li>}
          {typedNumber && !tags.some((t) => t.id === typedNumber) && (
            <li role="option" aria-selected={false} onMouseDown={(e) => { e.preventDefault(); onChange(typedNumber); setQuery(""); setOpen(false); }} className="cursor-pointer border-t border-line px-4 py-2 text-xs text-muted hover:bg-n-150">Use {typedNumber} anyway (it isn&apos;t in the library)</li>
          )}
        </ul>
      )}
    </div>
  );
}
