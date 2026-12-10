"use client";

import { MultiSelect } from "@/components/ui/multi-select";
import { useEffect, useMemo, useState, type ReactNode } from "react";
import { ArrowUpDown, ChevronsDown, ChevronsUp, FileImage, Funnel, Globe, Layers, RadioTower, Search, Tag, ToggleRight, TrendingUpDown, User, X } from "lucide-react";
import { FilterSelect } from "@/components/ui/filter-select";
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

/** Select and date inputs: the shared 40px field. */
export const selectCls = "field";

export interface AdFilterState { q: string; /** A content tag topic from the messaging library. */ topic: string; /** A content tag type (Brand/Scale, Product, Feature). */ type: string; platform: string; media: string; status: string; persona: string; funnel: string; geo: string; /** "with" or "none": ads that do / don't have any performance data. */ data: string; sort: string }
const EMPTY: AdFilterState = { q: "", topic: "", type: "", platform: "", media: "", status: "", persona: "", funnel: "", geo: "", data: "", sort: "launched" };

const FILTER_KEYS = ["q", "topic", "type", "platform", "media", "status", "persona", "funnel", "geo", "data", "sort"] as const;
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
    const byMedia = f.media ? ads.filter((a) => f.media.split(",").includes(mediaOf(a))) : ads;
    const base = f.data === "with" ? byMedia.filter((a) => stats[a.name]) : f.data === "none" ? byMedia.filter((a) => !stats[a.name]) : byMedia;
    const filtered = filterAds(base, { q: f.q, topic: f.topic || undefined, type: f.type || undefined, platform: f.platform || undefined, status: (f.status || undefined) as AdStatus | undefined, persona: f.persona || undefined, funnel: f.funnel || undefined, geo: f.geo || undefined });
    if (f.sort === "ctr") return [...filtered].sort((a, b) => (stats[b.name]?.ctr ?? -1) - (stats[a.name]?.ctr ?? -1));
    if (f.sort === "impressions") return [...filtered].sort((a, b) => (stats[b.name]?.impressions ?? -1) - (stats[a.name]?.impressions ?? -1));
    return sortAds(filtered, f.sort as SortKey);
  }, [ads, f, stats]);
  const active = !!(f.q || f.topic || f.type || f.platform || f.media || f.status || f.persona || f.funnel || f.geo || f.data);
  /** Any filter besides the search box. */
  const filtersOn = !!(f.topic || f.type || f.platform || f.media || f.status || f.persona || f.funnel || f.geo || f.data);
  const clear = () => { setF({ ...EMPTY, sort: f.sort }); onChange?.(); };
  /** Clears the filters but keeps the search. */
  const clearFilters = () => { setF({ ...EMPTY, q: f.q, sort: f.sort }); onChange?.(); };
  return { f, set, shown, active, filtersOn, clear, clearFilters, qs };
}

/** The search and filters in one box, with `children` beside it (the Ad gallery's Grid / Gallery / List switch). */
export function AdFilterBar({ ads, filters, showMedia = true, range, children }: { ads: AdRecord[]; filters: ReturnType<typeof useAdFilters>; showMedia?: boolean; /** A date range filter row; the page re-reads the numbers for the range. */ range?: { value: DateRange | null; quarters: Quarter[]; onChange: (r: DateRange | null) => void }; children?: ReactNode }) {
  const { f, set, filtersOn, clearFilters } = filters;
  const [open, setOpen] = useState(true);
  const topics = useMemo(() => distinct(ads, (a) => (a.content ? [a.content.topic] : [])), [ads]);
  const geos = useMemo(() => distinct(ads, (a) => a.tags.geo ?? []), [ads]);
  const types = useMemo(() => distinct(ads, (a) => (a.content?.type ? [a.content.type] : [])), [ads]);
  return (
    <div className="sticky top-0 z-30 flex flex-wrap items-start gap-4 pt-2 before:pointer-events-none before:absolute before:inset-x-0 before:top-0 before:-z-10 before:h-[calc(100%+32px)] before:bg-gradient-to-b before:from-(--panel-bg) before:from-[calc(100%-32px)] before:to-transparent">
      <div className="min-w-0 flex-1 basis-[32rem] space-y-4 card p-4">
        <label className="sr-only" htmlFor="ad-search">Search ads</label>
        <div className="flex items-center gap-2">
          <span className="relative block min-w-0 flex-1"><Search aria-hidden className="pointer-events-none absolute left-4 top-1/2 size-5 -translate-y-1/2 text-brand-neutral-550" /><input id="ad-search" type="search" value={f.q} onChange={(e) => set({ q: e.target.value })} placeholder="Search by ad, concept, keyword or ad copy" className="field pl-10 pr-32" />{f.q && <button type="button" onClick={() => set({ q: "" })} className="btn btn-sm btn-ghost absolute right-1 top-1/2 -translate-y-1/2"><X aria-hidden />Clear search</button>}</span>
          <button type="button" onClick={() => setOpen((o) => !o)} aria-expanded={open} aria-controls="ad-filter-grid" className="btn btn-md btn-secondary shrink-0">
            {open ? <ChevronsUp aria-hidden /> : <ChevronsDown aria-hidden />}{open ? "Collapse" : filtersOn ? "Filters on" : "Filters"}
          </button>
        </div>
        <div id="ad-filter-grid" className={`${open ? "grid" : "hidden"} items-start gap-4 grid-cols-[repeat(auto-fill,minmax(14rem,1fr))]`}>
          {range && <div className="col-span-full"><DateRangeFilter value={range.value} quarters={range.quarters} onChange={range.onChange} /></div>}
          <MultiSelect icon={RadioTower} label="Platform" value={f.platform} onChange={(v) => set({ platform: v })} options={distinct(ads, (a) => [a.platform]).map((p) => ({ value: p, label: PLATFORM_LABEL[p] ?? p }))} />
          {showMedia && <MultiSelect icon={FileImage} label="Media" value={f.media} onChange={(v) => set({ media: v })} options={MEDIA.map((m) => ({ value: m, label: m }))} />}
          <FilterSelect icon={ToggleRight} label="Status" value={f.status} onChange={(v) => set({ status: v })} className="capitalize"><option value="">All</option>{STATUSES.map((s) => <option key={s}>{s}</option>)}</FilterSelect>
          <FilterSelect icon={User} label="Persona" value={f.persona} onChange={(v) => set({ persona: v })}><option value="">All</option>{distinct(ads, (a) => a.tags.persona).map((p) => <option key={p}>{p}</option>)}</FilterSelect>
          <MultiSelect icon={Funnel} label="Funnel" value={f.funnel} onChange={(v) => set({ funnel: v })} options={distinct(ads, (a) => (a.tags.funnel ? [a.tags.funnel] : [])).map((p) => ({ value: p, label: p }))} />
          {geos.length > 0 && <MultiSelect icon={Globe} label="Geo" value={f.geo} onChange={(v) => set({ geo: v })} options={geos.map((g) => ({ value: g, label: g }))} />}
          {topics.length > 0 && <FilterSelect icon={Tag} label="Topic" value={f.topic} onChange={(v) => set({ topic: v })}><option value="">All</option>{topics.map((p) => <option key={p}>{p}</option>)}</FilterSelect>}
          {types.length > 0 && <FilterSelect icon={Layers} label="Type" value={f.type} onChange={(v) => set({ type: v })}><option value="">All</option>{types.map((p) => <option key={p}>{p}</option>)}</FilterSelect>}
          <FilterSelect icon={TrendingUpDown} label="Performance data" value={f.data} onChange={(v) => set({ data: v })}><option value="">All</option><option value="with">With data</option><option value="none">No data</option></FilterSelect>
          <FilterSelect icon={ArrowUpDown} label="Sort" value={f.sort} onChange={(v) => set({ sort: v })}>{SORTS.map((s) => <option key={s.value} value={s.value}>{s.label}</option>)}</FilterSelect>
          {filtersOn && <div><Button variant="ghost" size="md" onClick={clearFilters}><X /> Clear filters</Button></div>}
        </div>
      </div>
      {children}
    </div>
  );
}
