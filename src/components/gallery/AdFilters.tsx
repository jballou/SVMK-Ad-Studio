"use client";

import { useEffect, useMemo, useState, type ReactNode } from "react";
import { ChevronsDown, ChevronsUp, Search, X } from "lucide-react";
import { MEDIA, mediaOf } from "@/components/ads/badges";
import { Button } from "@/components/ui/button-1";
import { DateRangeFilter, type DateRange } from "@/components/ui/DateRangeFilter";
import type { Quarter } from "@/lib/analytics/range";
import { distinct, filterAds, sortAds } from "@/lib/ads/query";
import { STATUSES, type AdRecord, type AdStatus, type SortKey } from "@/lib/ads/types";
import { PLATFORM_LABEL } from "@/lib/ui/colors";

export interface AdStat { impressions: number; ctr?: number; spend?: number; clicks?: number; conversions?: number }

export const SORTS: { value: SortKey | "ctr" | "impressions"; label: string }[] = [
  { value: "launched", label: "Newest launch" },
  { value: "ctr", label: "Highest CTR" },
  { value: "impressions", label: "Most impressions" },
  { value: "name", label: "Name" },
  { value: "platform", label: "Platform" },
  { value: "status", label: "Status" },
];

export const selectCls = "h-10 rounded-tight border border-brand-neutral-250 bg-white px-2 text-sm focus-visible:border-brand-green-400 focus-visible:outline-2 focus-visible:outline-brand-green-400/40";

export interface AdFilterState { q: string; /** A content tag topic from the messaging library. */ topic: string; /** A content tag type (Brand/Scale, Product, Feature). */ type: string; platform: string; media: string; status: string; persona: string; funnel: string; /** "with" or "none": ads that do / don't have any performance data. */ data: string; sort: string }
const EMPTY: AdFilterState = { q: "", topic: "", type: "", platform: "", media: "", status: "", persona: "", funnel: "", data: "", sort: "launched" };

const FILTER_KEYS = ["q", "topic", "type", "platform", "media", "status", "persona", "funnel", "data", "sort"] as const;
/** The filters as a query string: only what differs from the defaults, plus any `extra` values (like the layout). */
export function filtersQuery(f: AdFilterState, extra: Record<string, string> = {}): string {
  const p = new URLSearchParams();
  for (const k of FILTER_KEYS) if (f[k] && f[k] !== EMPTY[k]) p.set(k, f[k]);
  for (const [k, v] of Object.entries(extra)) if (v) p.set(k, v);
  return p.toString();
}

/** The gallery's search, filters and sort, shared by the Ad gallery and the Video Gallery. `onChange` runs whenever a filter changes. The state is kept in the URL, so reloads, bookmarks and Back keep it. */
export function useAdFilters(ads: AdRecord[], stats: Record<string, AdStat>, initial: Partial<AdFilterState> = {}, onChange?: () => void, extra: Record<string, string> = {}) {
  const [f, setF] = useState<AdFilterState>({ ...EMPTY, ...Object.fromEntries(Object.entries(initial).filter(([, v]) => v)) });
  const qs = filtersQuery(f, extra);
  useEffect(() => {
    const url = `${window.location.pathname}${qs ? `?${qs}` : ""}`;
    if (url !== `${window.location.pathname}${window.location.search}`) window.history.replaceState(window.history.state, "", url);
  }, [qs]);
  const set = (patch: Partial<AdFilterState>) => { setF((s) => ({ ...s, ...patch })); if (!("sort" in patch)) onChange?.(); };
  const shown = useMemo(() => {
    const byMedia = f.media ? ads.filter((a) => mediaOf(a) === f.media) : ads;
    const base = f.data === "with" ? byMedia.filter((a) => stats[a.name]) : f.data === "none" ? byMedia.filter((a) => !stats[a.name]) : byMedia;
    const filtered = filterAds(base, { q: f.q, topic: f.topic || undefined, type: f.type || undefined, platform: f.platform || undefined, status: (f.status || undefined) as AdStatus | undefined, persona: f.persona || undefined, funnel: f.funnel || undefined });
    if (f.sort === "ctr") return [...filtered].sort((a, b) => (stats[b.name]?.ctr ?? -1) - (stats[a.name]?.ctr ?? -1));
    if (f.sort === "impressions") return [...filtered].sort((a, b) => (stats[b.name]?.impressions ?? -1) - (stats[a.name]?.impressions ?? -1));
    return sortAds(filtered, f.sort as SortKey);
  }, [ads, f, stats]);
  const active = !!(f.q || f.topic || f.type || f.platform || f.media || f.status || f.persona || f.funnel || f.data);
  const clear = () => { setF({ ...EMPTY, sort: f.sort }); onChange?.(); };
  return { f, set, shown, active, clear, qs };
}

/** The search and filters in one box, with `children` beside it (the Ad gallery's Grid / Gallery / List switch). */
export function AdFilterBar({ ads, filters, showMedia = true, range, children }: { ads: AdRecord[]; filters: ReturnType<typeof useAdFilters>; showMedia?: boolean; /** A date range filter row; the page re-reads the numbers for the range. */ range?: { value: DateRange | null; quarters: Quarter[]; onChange: (r: DateRange | null) => void }; children?: ReactNode }) {
  const { f, set, active, clear } = filters;
  const label = "block text-xs font-medium text-brand-neutral-650";
  const sel = `${selectCls} mt-2 block w-full`;
  const [open, setOpen] = useState(true);
  const topics = useMemo(() => distinct(ads, (a) => (a.content ? [a.content.topic] : [])), [ads]);
  const types = useMemo(() => distinct(ads, (a) => (a.content?.type ? [a.content.type] : [])), [ads]);
  return (
    <div className="sticky top-0 z-30 flex flex-wrap items-start gap-4 pt-2 before:pointer-events-none before:absolute before:inset-x-0 before:top-0 before:-z-10 before:h-[calc(100%+32px)] before:bg-gradient-to-b before:from-(--panel-bg) before:from-[calc(100%-32px)] before:to-transparent">
      <div className="min-w-0 flex-1 basis-[32rem] space-y-4 rounded-loose border border-brand-neutral-200 bg-white p-4">
        <label className="sr-only" htmlFor="ad-search">Search ads</label>
        <div className="flex items-center gap-2">
          <span className="relative block min-w-0 flex-1"><Search aria-hidden className="pointer-events-none absolute left-4 top-1/2 size-5 -translate-y-1/2 text-brand-neutral-550" /><input id="ad-search" type="search" value={f.q} onChange={(e) => set({ q: e.target.value })} placeholder="Search by ad, concept or keyword" className="h-10 w-full rounded-tight border border-brand-neutral-250 bg-white pl-10 pr-4 text-base focus-visible:border-brand-green-400 focus-visible:outline-2 focus-visible:outline-brand-green-400/40" /></span>
          <button type="button" onClick={() => setOpen((o) => !o)} aria-expanded={open} aria-controls="ad-filter-grid" className="btn btn-md btn-secondary shrink-0">
            {open ? <ChevronsUp aria-hidden /> : <ChevronsDown aria-hidden />}{open ? "Collapse" : active ? "Filters on" : "Filters"}
          </button>
        </div>
        <div id="ad-filter-grid" className={`${open ? "grid" : "hidden"} grid-cols-2 items-end gap-4 sm:grid-cols-4`}>
          {range && <div className="col-span-full"><DateRangeFilter value={range.value} quarters={range.quarters} onChange={range.onChange} /></div>}
          <label className={label}>Platform<select value={f.platform} onChange={(e) => set({ platform: e.target.value })} className={sel}><option value="">All</option>{distinct(ads, (a) => [a.platform]).map((p) => <option key={p} value={p}>{PLATFORM_LABEL[p] ?? p}</option>)}</select></label>
          {showMedia && <label className={label}>Media<select value={f.media} onChange={(e) => set({ media: e.target.value })} className={sel}><option value="">All</option>{MEDIA.map((m) => <option key={m}>{m}</option>)}</select></label>}
          <label className={label}>Status<select value={f.status} onChange={(e) => set({ status: e.target.value })} className={`${sel} capitalize`}><option value="">All</option>{STATUSES.map((s) => <option key={s}>{s}</option>)}</select></label>
          <label className={label}>Persona<select value={f.persona} onChange={(e) => set({ persona: e.target.value })} className={sel}><option value="">All</option>{distinct(ads, (a) => a.tags.persona).map((p) => <option key={p}>{p}</option>)}</select></label>
          <label className={label}>Funnel<select value={f.funnel} onChange={(e) => set({ funnel: e.target.value })} className={sel}><option value="">All</option>{distinct(ads, (a) => (a.tags.funnel ? [a.tags.funnel] : [])).map((p) => <option key={p}>{p}</option>)}</select></label>
          {topics.length > 0 && <label className={label}>Topic<select value={f.topic} onChange={(e) => set({ topic: e.target.value })} className={sel}><option value="">All</option>{topics.map((p) => <option key={p}>{p}</option>)}</select></label>}
          {types.length > 0 && <label className={label}>Type<select value={f.type} onChange={(e) => set({ type: e.target.value })} className={sel}><option value="">All</option>{types.map((p) => <option key={p}>{p}</option>)}</select></label>}
          <label className={label}>Performance data<select value={f.data} onChange={(e) => set({ data: e.target.value })} className={sel}><option value="">All</option><option value="with">With data</option><option value="none">No data</option></select></label>
          <label className={label}>Sort<select value={f.sort} onChange={(e) => set({ sort: e.target.value })} className={sel}>{SORTS.map((s) => <option key={s.value} value={s.value}>{s.label}</option>)}</select></label>
          {active && <div><Button variant="ghost" size="md" onClick={clear}><X /> Clear</Button></div>}
        </div>
      </div>
      {children}
    </div>
  );
}
