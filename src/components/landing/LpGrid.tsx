"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { Eye, File, Form, Images, Search, UserPlus, X } from "lucide-react";
import { Reload } from "@/components/gallery/FindPictures";
import { selectCls } from "@/components/gallery/AdFilters";
import { LpShot } from "@/components/landing/LpShot";
import { EmptyState } from "@/components/ui/primitives";
import type { SiteStats } from "@/lib/landing/dummy-stats";
import { fmtCompact, fmtMoney } from "@/lib/format";

export interface LpCardData { key: string; url: string; title: string; host: string; ads: number; platforms: string[]; impressions: number; spend: number; conversions: number; site?: SiteStats }

/** Landing pages as cards: a picture of the page, how many ads send people there, and what they delivered. */
const SORTS = [["ads", "Most ads"], ["impressions", "Most impressions"], ["spend", "Most spend"], ["name", "Name"]] as const;

export function LpGrid({ pages, initial = {} }: { pages: LpCardData[]; initial?: { q?: string; platform?: string; sort?: string } }) {
  const [q, setQ] = useState(initial.q ?? "");
  const [platform, setPlatform] = useState(initial.platform ?? "");
  const [sort, setSort] = useState<(typeof SORTS)[number][0]>(SORTS.some(([v]) => v === initial.sort) ? (initial.sort as (typeof SORTS)[number][0]) : "ads");
  // The view is kept in the URL, so reloads, bookmarks and the Back link return to it.
  const qs = useMemo(() => { const p = new URLSearchParams(); if (q) p.set("q", q); if (platform) p.set("platform", platform); if (sort !== "ads") p.set("sort", sort); return p.toString(); }, [q, platform, sort]);
  useEffect(() => {
    const url = `${window.location.pathname}${qs ? `?${qs}` : ""}`;
    if (url !== `${window.location.pathname}${window.location.search}`) window.history.replaceState(window.history.state, "", url);
  }, [qs]);
  const platforms = useMemo(() => [...new Set(pages.flatMap((p) => p.platforms))].sort(), [pages]);
  const shown = useMemo(() => {
    const n = q.trim().toLowerCase();
    const list = pages.filter((p) => (!platform || p.platforms.includes(platform)) && (!n || `${p.title} ${p.url}`.toLowerCase().includes(n)));
    const by = { ads: (a: LpCardData, b: LpCardData) => b.ads - a.ads, impressions: (a: LpCardData, b: LpCardData) => b.impressions - a.impressions, spend: (a: LpCardData, b: LpCardData) => b.spend - a.spend, name: (a: LpCardData, b: LpCardData) => a.title.localeCompare(b.title) }[sort];
    return [...list].sort(by);
  }, [pages, q, platform, sort]);
  const active = !!(q || platform);
  const label = "text-xs font-medium text-brand-neutral-650";
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end gap-4 rounded-loose border border-brand-neutral-200 bg-white p-4">
        <label className={label}>Search
          <span className="relative mt-0 block"><Search aria-hidden className="pointer-events-none absolute left-2.5 top-1/2 size-4 -translate-y-1/2 text-brand-neutral-550" /><input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Page or URL" className={`${selectCls} w-48 pl-8`} /></span>
        </label>
        <label className={label}>Platform<select value={platform} onChange={(e) => setPlatform(e.target.value)} className={`${selectCls} mt-0 block`}><option value="">All</option>{platforms.map((p) => <option key={p}>{p}</option>)}</select></label>
        <label className={label}>Sort<select value={sort} onChange={(e) => setSort(e.target.value as typeof sort)} className={`${selectCls} mt-0 block`}>{SORTS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></label>
        {active && <button type="button" className="btn btn-md btn-ghost" onClick={() => { setQ(""); setPlatform(""); }}><X aria-hidden /> Clear</button>}
      </div>
      <div className="flex min-h-9 flex-wrap items-center gap-4">
        <p className="text-sm text-brand-neutral-650" aria-live="polite">{shown.length} of {pages.length} landing pages</p>
        <div className="ml-auto"><Reload /></div>
      </div>
      {shown.length === 0 ? <EmptyState title="No landing pages match" body="Try removing a filter or a different search." /> : (
        <ul className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4">
          {shown.map((p) => (
            <li key={p.key} className="card overflow-hidden !rounded-tight transition-colors hover:border-brand-green-500">
              <Link href={`/landing-gallery/${p.key}${qs ? `?${qs}` : ""}`} className="block focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-periwinkle-500">
                <LpShot url={p.url} title={p.title} width={800} className="w-full border-b border-line" />
                <div className="space-y-2 p-4">
                  <p className="truncate text-sm font-semibold text-ink" title={p.title}>{p.title}</p>
                  <p className="truncate text-xs text-muted" title={p.url}>{p.host}</p>
                  <p className="flex items-center gap-2 text-xs text-muted"><Images aria-hidden className="size-3.5" /> {p.ads.toLocaleString("en-US")} ads · {p.platforms.length} platform{p.platforms.length === 1 ? "" : "s"}</p>
                  {p.impressions > 0 && <p className="flex items-center gap-2 text-xs text-muted"><Eye aria-hidden className="size-3.5" /> {fmtCompact(p.impressions)} · {fmtMoney(p.spend)} · {p.conversions.toLocaleString("en-US")} conv.</p>}
                  {p.site && <p className="flex items-center gap-4 text-xs text-muted">{([["Page views", File, p.site.pageViews], ["Account sign-ups", UserPlus, p.site.signups], ["Lead / form fills", Form, p.site.formFills]] as const).map(([label, Icon, v]) => v && <span key={label} className="flex items-center gap-2" title={`${label}${v.sample ? " (sample)" : ""}`}><Icon aria-hidden className="size-3.5" />{fmtCompact(v.value)}{v.sample ? "*" : ""}</span>)}</p>}
                </div>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
