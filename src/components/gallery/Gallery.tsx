"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { Banknote, Download, Eye, Form, ImageUpscale, LayoutGrid, List, MousePointerClick, Rows3, Search, X } from "lucide-react";
import { Tip } from "@/components/ui/tip";
import { Reload } from "@/components/gallery/FindPictures";
import { AdArt } from "@/components/ads/AdArt";
import { FormatIcon, MEDIA, PlatformBadge, StatusChip, mediaOf } from "@/components/ads/badges";
import { Button } from "@/components/ui/button-1";
import { EmptyState } from "@/components/ui/primitives";
import { distinct, filterAds, sortAds } from "@/lib/ads/query";
import { STATUSES, type AdRecord, type AdStatus, type SortKey, type ViewMode } from "@/lib/ads/types";
import { fmtCompact, fmtDate, fmtMoney, fmtPct } from "@/lib/format";

export interface AdStat {
  impressions: number;
  ctr?: number;
  spend?: number;
  conversions?: number;
}

/** The numbers on a card, each with its own icon and a hover label. */
function Metrics({ stat, resizes }: { stat?: AdStat; resizes: number }) {
  const items = [
    { Icon: Eye, label: "Impressions", value: stat ? fmtCompact(stat.impressions) : "—" },
    { Icon: MousePointerClick, label: "Click-through rate (CTR)", value: fmtPct(stat?.ctr) },
    { Icon: Banknote, label: "Spend", value: stat?.spend === undefined ? "—" : fmtMoney(stat.spend) },
    { Icon: Form, label: "Conversions (MQL)", value: stat?.conversions === undefined ? "—" : fmtCompact(stat.conversions) },
    { Icon: ImageUpscale, label: resizes === 1 ? "1 other size of this ad" : `${resizes} other sizes of this ad`, value: String(resizes) },
  ];
  return (
    <ul className="flex flex-wrap items-center gap-x-4 gap-y-2 text-xs text-brand-neutral-750">
      {items.map(({ Icon, label, value }) => (
        <li key={label}><Tip label={label}><span className="inline-flex items-center gap-2"><Icon aria-hidden className="size-4 text-brand-neutral-650" /><span className="tabular-nums"><span className="sr-only">{label}: </span>{value}</span></span></Tip></li>
      ))}
    </ul>
  );
}

const PAGE = 48;
const SORTS: { value: SortKey | "ctr" | "impressions"; label: string }[] = [
  { value: "launched", label: "Newest launch" },
  { value: "ctr", label: "Highest CTR" },
  { value: "impressions", label: "Most impressions" },
  { value: "name", label: "Name" },
  { value: "platform", label: "Platform" },
  { value: "status", label: "Status" },
];

const selectCls = "h-9 rounded-tight border border-brand-neutral-250 bg-white px-2 text-sm focus-visible:border-brand-green-400 focus-visible:outline-2 focus-visible:outline-brand-green-400/40";

function Tags({ ad, max = 5 }: { ad: AdRecord; max?: number }) {
  const tags = [...ad.tags.persona, ad.tags.funnel, ad.tags.offer, ...(ad.tags.geo ?? [])].filter(Boolean) as string[];
  return (
    <ul className="flex flex-wrap gap-2">
      {tags.slice(0, max).map((t) => <li key={t} className="rounded-tight bg-brand-neutral-150 px-2 py-0 text-xs text-brand-neutral-750">{t}</li>)}
      {tags.length > max && <li className="px-2 py-0 text-xs text-brand-neutral-650">+{tags.length - max}</li>}
    </ul>
  );
}

function Thumb({ ad, max }: { ad: AdRecord; max: number }) {
  const r = ad.width / ad.height;
  const w = r >= 1 ? max : Math.round(max * r);
  return <div style={{ width: w }} className="overflow-hidden"><AdArt art={ad.art} copy={ad.copy} width={ad.width} height={ad.height} showCta={max > 90} composition={ad.composition} placementKey={ad.placement} imageUrl={ad.imageUrl} /></div>;
}

/** The ad as large as the well allows: as wide as the well, unless that would make it taller than `height`. */
function Fit({ ad, height }: { ad: AdRecord; height: number }) {
  const r = ad.width / ad.height;
  return <div style={{ width: `min(100%, ${Math.round(height * r)}px)` }} className="overflow-hidden"><AdArt art={ad.art} copy={ad.copy} width={ad.width} height={ad.height} showCta composition={ad.composition} placementKey={ad.placement} imageUrl={ad.imageUrl} /></div>;
}

const card = (selected: boolean) => `rounded-loose border bg-white transition-colors ${selected ? "border-ink ring-1 ring-ink" : "border-brand-neutral-200 hover:border-brand-green-500"}`;

export function Gallery({ initial, stats, initialFilters = {} }: { initial: AdRecord[]; stats: Record<string, AdStat>; initialFilters?: { q?: string; status?: string; platform?: string } }) {
  const ads = initial;
  const [view, setView] = useState<ViewMode>("grid");
  const [sort, setSort] = useState<string>("launched");
  const [q, setQ] = useState(initialFilters.q ?? "");
  const [platform, setPlatform] = useState(initialFilters.platform ?? "");
  const [status, setStatusFilter] = useState(initialFilters.status ?? "");
  const [media, setMedia] = useState("");
  const [persona, setPersona] = useState("");
  const [funnel, setFunnel] = useState("");
  const [limit, setLimit] = useState(PAGE);
  const [picked, setPicked] = useState<Set<string>>(new Set());

  const resizes = useMemo(() => {
    const sizes = new Map<string, Set<string>>();
    for (const a of ads) { const k = `${a.conceptKey}|${a.platform}`; sizes.set(k, (sizes.get(k) ?? new Set()).add(`${a.width}x${a.height}`)); }
    return (a: AdRecord) => Math.max(0, (sizes.get(`${a.conceptKey}|${a.platform}`)?.size ?? 1) - 1);
  }, [ads]);

  const shown = useMemo(() => {
    const filtered = filterAds(media ? ads.filter((a) => mediaOf(a) === media) : ads, { q, platform: platform || undefined, status: (status || undefined) as AdStatus | undefined, persona: persona || undefined, funnel: funnel || undefined });
    if (sort === "ctr") return [...filtered].sort((a, b) => (stats[b.name]?.ctr ?? -1) - (stats[a.name]?.ctr ?? -1));
    if (sort === "impressions") return [...filtered].sort((a, b) => (stats[b.name]?.impressions ?? -1) - (stats[a.name]?.impressions ?? -1));
    return sortAds(filtered, sort as SortKey);
  }, [ads, q, platform, media, status, persona, funnel, sort, stats]);

  const filtersActive = !!(q || platform || media || status || persona || funnel);
  const clear = () => { setQ(""); setPlatform(""); setMedia(""); setStatusFilter(""); setPersona(""); setFunnel(""); setLimit(PAGE); };
  const visible = shown.slice(0, limit);
  const toggle = (name: string) => setPicked((s) => { const n = new Set(s); if (n.has(name)) n.delete(name); else n.add(name); return n; });
  const exportHref = `/export?ads=${encodeURIComponent([...picked].slice(0, 60).join(","))}`;

  // A plain function (not a component) so checkboxes keep focus across re-renders.
  const pick = (ad: AdRecord) => (
    <input type="checkbox" checked={picked.has(ad.name)} onChange={() => toggle(ad.name)} aria-label={`Select ${ad.name}`} className="size-4 accent-brand-green-600" />
  );

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end gap-4 rounded-loose border border-brand-neutral-200 bg-white p-4">
        <label className="text-xs font-medium text-brand-neutral-650">Search
          <span className="relative mt-0 block"><Search aria-hidden className="pointer-events-none absolute left-2.5 top-1/2 size-4 -translate-y-1/2 text-brand-neutral-550" /><input value={q} onChange={(e) => { setQ(e.target.value); setLimit(PAGE); }} placeholder="Ad or concept" className={`${selectCls} w-48 pl-8`} /></span>
        </label>
        <label className="text-xs font-medium text-brand-neutral-650">Platform<select value={platform} onChange={(e) => { setPlatform(e.target.value); setLimit(PAGE); }} className={`${selectCls} mt-0 block`}><option value="">All</option>{distinct(ads, (a) => [a.platform]).map((p) => <option key={p}>{p}</option>)}</select></label>
        <label className="text-xs font-medium text-brand-neutral-650">Media<select value={media} onChange={(e) => { setMedia(e.target.value); setLimit(PAGE); }} className={`${selectCls} mt-0 block`}><option value="">All</option>{MEDIA.map((m) => <option key={m}>{m}</option>)}</select></label>
        <label className="text-xs font-medium text-brand-neutral-650">Status<select value={status} onChange={(e) => { setStatusFilter(e.target.value); setLimit(PAGE); }} className={`${selectCls} mt-0 block capitalize`}><option value="">All</option>{STATUSES.map((s) => <option key={s}>{s}</option>)}</select></label>
        <label className="text-xs font-medium text-brand-neutral-650">Persona<select value={persona} onChange={(e) => { setPersona(e.target.value); setLimit(PAGE); }} className={`${selectCls} mt-0 block`}><option value="">All</option>{distinct(ads, (a) => a.tags.persona).map((p) => <option key={p}>{p}</option>)}</select></label>
        <label className="text-xs font-medium text-brand-neutral-650">Funnel<select value={funnel} onChange={(e) => { setFunnel(e.target.value); setLimit(PAGE); }} className={`${selectCls} mt-0 block`}><option value="">All</option>{distinct(ads, (a) => (a.tags.funnel ? [a.tags.funnel] : [])).map((p) => <option key={p}>{p}</option>)}</select></label>
        <label className="text-xs font-medium text-brand-neutral-650">Sort<select value={sort} onChange={(e) => setSort(e.target.value)} className={`${selectCls} mt-0 block`}>{SORTS.map((s) => <option key={s.value} value={s.value}>{s.label}</option>)}</select></label>
        {filtersActive && <Button variant="ghost" size="md" onClick={clear}><X /> Clear</Button>}
        <div suppressHydrationWarning className="seg seg-md ml-auto" role="group" aria-label="View">
          {([["grid", LayoutGrid, "Grid"], ["gallery", Rows3, "Gallery"], ["list", List, "List"]] as const).map(([v, Icon, label]) => (
            <button key={v} type="button" aria-pressed={view === v} onClick={() => setView(v)} className="seg-item"><Icon className="size-4" aria-hidden /> {label}</button>
          ))}
        </div>
      </div>

      <div className="flex min-h-9 flex-wrap items-center gap-4">
        <p className="text-sm text-brand-neutral-650" aria-live="polite">{shown.length} of {ads.length} ads</p>
        <div className="ml-auto"><Reload /></div>
        {picked.size > 0 && (
          <div className="flex items-center gap-2">
            <span className="text-sm text-brand-neutral-750">{picked.size} selected</span>
            <Button variant="ghost" size="sm" onClick={() => setPicked(new Set())}>Clear</Button>
            <Button size="sm" asChild><Link href={exportHref}><Download /> Export</Link></Button>
          </div>
        )}
      </div>

      {shown.length === 0 && <EmptyState title="No ads match these filters" body="Try removing a filter or searching for a different concept." action={<Button variant="outline" onClick={clear}>Clear filters</Button>} />}

      {view === "grid" && (
        <ul className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4 2xl:grid-cols-5">
          {visible.map((ad) => (
            <li key={ad.id} className={`group flex flex-col gap-4 p-4 ${card(picked.has(ad.name))}`}>
              <div className="relative flex h-56 items-center justify-center rounded-tight bg-brand-neutral-100 p-4">
                <Link href={`/gallery/${ad.name}`} className="flex h-full w-full items-center justify-center focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-periwinkle-500" aria-label={`Open ${ad.name}`}><Fit ad={ad} height={192} /></Link>
                <span className={`absolute left-2 top-2 ${picked.has(ad.name) ? "opacity-100" : "opacity-100 sm:opacity-0 sm:group-focus-within:opacity-100 sm:group-hover:opacity-100"}`}>{pick(ad)}</span>
              </div>
              <div className="min-w-0 space-y-2">
                <Link href={`/gallery/${ad.name}`} className="block truncate text-sm font-semibold hover:underline" title={ad.name}>{ad.campaign ?? ad.name}</Link>
                <p className="flex flex-wrap items-center gap-x-2 gap-y-0 text-xs text-brand-neutral-650"><FormatIcon ad={ad} /><span className="tabular-nums">{ad.width}×{ad.height}</span><span aria-hidden>·</span><PlatformBadge platform={ad.platform} /></p>
              </div>
              <Metrics stat={stats[ad.name]} resizes={resizes(ad)} />
              <div className="mt-auto"><StatusChip status={ad.status} /></div>
            </li>
          ))}
        </ul>
      )}

      {view === "gallery" && (
        <ul className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {visible.map((ad) => (
            <li key={ad.id} className={`flex flex-col gap-4 p-4 ${card(picked.has(ad.name))}`}>
              <div className="flex h-72 items-center justify-center rounded-tight bg-brand-neutral-100 p-4"><Link href={`/gallery/${ad.name}`} aria-label={`Open ${ad.name}`}><Thumb ad={ad} max={260} /></Link></div>
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <Link href={`/gallery/${ad.name}`} className="block truncate text-sm font-semibold hover:underline" title={ad.name}>{ad.campaign ?? ad.name}</Link>
                  <p className="mt-0 text-xs text-brand-neutral-650">{ad.launchedAt ? `launched ${fmtDate(ad.launchedAt)}` : "not launched"}{ad.pausedAt ? ` · paused ${fmtDate(ad.pausedAt)}` : ""}</p>
                </div>
                {pick(ad)}
              </div>
              <div className="flex flex-wrap items-center gap-x-4 gap-y-0"><FormatIcon ad={ad} /><span className="text-xs tabular-nums text-brand-neutral-650">{ad.width}×{ad.height}</span><PlatformBadge platform={ad.platform} /><span className="text-xs text-brand-neutral-650">{fmtCompact(stats[ad.name]?.impressions ?? 0)} impr · CTR {fmtPct(stats[ad.name]?.ctr)}</span></div>
              <Tags ad={ad} />
              <div className="mt-auto"><StatusChip status={ad.status} /></div>
            </li>
          ))}
        </ul>
      )}

      {view === "list" && (
        <div className="overflow-x-auto rounded-loose border border-brand-neutral-200 bg-white">
          <table className="w-full min-w-[860px] text-left text-sm">
            <caption className="sr-only">Ads</caption>
            <thead className="border-b border-brand-neutral-200 text-xs text-brand-neutral-650">
              <tr><th className="w-10 px-4 py-2"><span className="sr-only">Select</span></th><th className="px-2 py-2 font-medium">Creative</th><th className="px-2 font-medium">Name</th><th className="px-2 font-medium">Platform</th><th className="px-2 font-medium">Launched</th><th className="px-2 text-right font-medium">Impr.</th><th className="px-2 text-right font-medium">CTR</th><th className="px-2 font-medium">Tags</th><th className="px-4 font-medium">Status</th></tr>
            </thead>
            <tbody className="divide-y divide-brand-neutral-150">
              {visible.map((ad) => (
                <tr key={ad.id} className="hover:bg-brand-neutral-50">
                  <td className="px-4 py-2">{pick(ad)}</td>
                  <td className="px-2 py-2"><Link href={`/gallery/${ad.name}`} aria-label={`Open ${ad.name}`}><Thumb ad={ad} max={56} /></Link></td>
                  <td className="px-2"><Link href={`/gallery/${ad.name}`} className="font-medium hover:underline">{ad.name}</Link><span className="block text-xs text-brand-neutral-650">{ad.campaign}</span></td>
                  <td className="px-2"><PlatformBadge platform={ad.platform} /><span className="block text-xs text-brand-neutral-650">{ad.width}×{ad.height}</span></td>
                  <td className="px-2 text-brand-neutral-750">{fmtDate(ad.launchedAt)}{ad.pausedAt && <span className="block text-xs text-brand-orange-600">paused {fmtDate(ad.pausedAt)}</span>}</td>
                  <td className="px-2 text-right tabular-nums">{fmtCompact(stats[ad.name]?.impressions ?? 0)}</td>
                  <td className="px-2 text-right tabular-nums">{fmtPct(stats[ad.name]?.ctr)}</td>
                  <td className="px-2"><Tags ad={ad} max={3} /></td>
                  <td className="px-4"><StatusChip status={ad.status} /></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {shown.length > visible.length && (
        <div className="flex justify-center pt-2"><Button variant="outline" onClick={() => setLimit((l) => l + PAGE)}>Show {Math.min(PAGE, shown.length - visible.length)} more ({shown.length - visible.length} remaining)</Button></div>
      )}
    </div>
  );
}
