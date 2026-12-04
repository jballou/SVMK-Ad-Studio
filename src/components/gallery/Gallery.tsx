"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { Banknote, Download, Eye, Form, ImageUpscale, LayoutGrid, List, MousePointerClick, Rows3 } from "lucide-react";
import { Tip } from "@/components/ui/tip";
import { Reload } from "@/components/gallery/FindPictures";
import { AdArt } from "@/components/ads/AdArt";
import { AdVisual } from "@/components/gallery/AdVisual";
import { DamMissing, FormatIcon, PlatformBadge, StatusChip, formatKind } from "@/components/ads/badges";
import { AdFilterBar, useAdFilters, type AdFilterState, type AdStat } from "@/components/gallery/AdFilters";
import { Button } from "@/components/ui/button-1";
import { EmptyState } from "@/components/ui/primitives";
import { adPath } from "@/lib/ads/origin";
import type { AdRecord, ViewMode } from "@/lib/ads/types";
import { fmtCompact, fmtDate, fmtLaunch, fmtMoney, fmtPct } from "@/lib/format";

export type { AdStat };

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
  return <div style={{ width: w }} className="overflow-hidden"><AdArt art={ad.art} copy={ad.copy} width={ad.width} height={ad.height} showCta={max > 90} composition={ad.composition} placementKey={ad.placement} imageUrl={ad.imageUrl} audio={formatKind(ad) === "Audio"} /></div>;
}

const card = (selected: boolean) => `rounded-loose border bg-white transition-colors ${selected ? "border-ink ring-1 ring-ink" : "border-brand-neutral-200 hover:border-brand-green-500"}`;

export function Gallery({ initial, stats, initialFilters = {} }: { initial: AdRecord[]; stats: Record<string, AdStat>; initialFilters?: Partial<AdFilterState> & { layout?: string } }) {
  const ads = initial;
  const [view, setView] = useState<ViewMode>(initialFilters.layout === "gallery" || initialFilters.layout === "list" ? initialFilters.layout : "grid");
  const [limit, setLimit] = useState(PAGE);
  const filters = useAdFilters(ads, stats, initialFilters, () => setLimit(PAGE), { layout: view === "grid" ? "" : view });
  const href = (name: string) => adPath({ kind: "gallery" }, name, filters.qs);
  const { shown, clear } = filters;
  const [picked, setPicked] = useState<Set<string>>(new Set());

  const resizes = useMemo(() => {
    const sizes = new Map<string, Set<string>>();
    for (const a of ads) { const k = `${a.conceptKey}|${a.platform}`; sizes.set(k, (sizes.get(k) ?? new Set()).add(`${a.width}x${a.height}`)); }
    return (a: AdRecord) => Math.max(0, (sizes.get(`${a.conceptKey}|${a.platform}`)?.size ?? 1) - 1);
  }, [ads]);

  const visible = shown.slice(0, limit);
  const toggle = (name: string) => setPicked((s) => { const n = new Set(s); if (n.has(name)) n.delete(name); else n.add(name); return n; });
  const exportHref = `/export?ads=${encodeURIComponent([...picked].slice(0, 60).join(","))}`;

  // A plain function (not a component) so checkboxes keep focus across re-renders.
  const pick = (ad: AdRecord) => (
    <input type="checkbox" checked={picked.has(ad.name)} onChange={() => toggle(ad.name)} aria-label={`Select ${ad.name}`} className="size-4 accent-brand-green-600" />
  );

  return (
    <div className="space-y-4">
      <AdFilterBar ads={ads} filters={filters}>
        <div suppressHydrationWarning className="seg seg-md ml-auto" role="group" aria-label="View">
          {([["grid", LayoutGrid, "Grid"], ["gallery", Rows3, "Gallery"], ["list", List, "List"]] as const).map(([v, Icon, label]) => (
            <button key={v} type="button" aria-pressed={view === v} onClick={() => setView(v)} className="seg-item"><Icon className="size-4" aria-hidden /> {label}</button>
          ))}
        </div>
      </AdFilterBar>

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
                <div className="flex h-full w-full items-center justify-center"><AdVisual ad={ad} href={href(ad.name)} height={192} zoomable anchored /></div>
                <span className={`absolute left-2 top-2 ${picked.has(ad.name) ? "opacity-100" : "opacity-100 sm:opacity-0 sm:group-focus-within:opacity-100 sm:group-hover:opacity-100"}`}>{pick(ad)}</span>
              </div>
              <div className="min-w-0 space-y-2">
                <Link href={href(ad.name)} className="block truncate text-sm font-semibold hover:underline" title={ad.name}>{ad.campaign ?? ad.name}</Link>
                <p className="flex flex-wrap items-center gap-x-2 gap-y-0 text-xs text-brand-neutral-650"><FormatIcon ad={ad} /><span className="tabular-nums">{ad.width}×{ad.height}</span><span aria-hidden>·</span><PlatformBadge platform={ad.platform} /></p>
                <DamMissing ad={ad} />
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
              <div className="relative flex h-72 items-center justify-center rounded-tight bg-brand-neutral-100 p-4"><AdVisual ad={ad} href={href(ad.name)} max={260} anchored /></div>
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <Link href={href(ad.name)} className="block truncate text-sm font-semibold hover:underline" title={ad.name}>{ad.campaign ?? ad.name}</Link>
                  <p className="mt-0 text-xs text-brand-neutral-650">{ad.launchedAt ? `launched ${fmtLaunch(ad.launchedAt, ad.launchMonthOnly)}` : "not launched"}{ad.pausedAt ? ` · paused ${fmtDate(ad.pausedAt)}` : ""}</p>
                  <DamMissing ad={ad} />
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
                  <td className="px-2 py-2"><Link href={href(ad.name)} aria-label={`Open ${ad.name}`}><Thumb ad={ad} max={56} /></Link></td>
                  <td className="px-2"><Link href={href(ad.name)} className="font-medium hover:underline">{ad.name}</Link><span className="block text-xs text-brand-neutral-650">{ad.campaign}</span><DamMissing ad={ad} /></td>
                  <td className="px-2"><PlatformBadge platform={ad.platform} /><span className="block text-xs text-brand-neutral-650">{ad.width}×{ad.height}</span></td>
                  <td className="px-2 text-brand-neutral-750">{fmtLaunch(ad.launchedAt, ad.launchMonthOnly)}{ad.pausedAt && <span className="block text-xs text-brand-orange-600">paused {fmtDate(ad.pausedAt)}</span>}</td>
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
