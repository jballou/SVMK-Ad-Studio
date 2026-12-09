"use client";

import { creativeName } from "@/lib/ads/names";
import Link from "next/link";
import { useMemo, useState, type ReactNode } from "react";
import { usePathname, useRouter } from "next/navigation";
import type { DateRange } from "@/components/ui/DateRangeFilter";
import type { Quarter } from "@/lib/analytics/range";
import { Banknote, Eye, Form, Funnel, ImageUpscale, LayoutGrid, List, MousePointerClick, Rows3, ThumbsUp } from "lucide-react";
import { Tip } from "@/components/ui/tip";
import { Reload } from "@/components/gallery/FindPictures";
import { AdArt, placeholderFor } from "@/components/ads/AdArt";
import { AdVisual } from "@/components/gallery/AdVisual";
import { DamMissing, DataMissing, FormatIcon, PlatformBadge, StatusChip, formatKind } from "@/components/ads/badges";
import { AdFilterBar, useAdFilters, type AdFilterState, type AdStat } from "@/components/gallery/AdFilters";
import { Button } from "@/components/ui/button-1";
import { EmptyState } from "@/components/ui/primitives";
import { adPath } from "@/lib/ads/origin";
import type { AdRecord, ViewMode } from "@/lib/ads/types";
import { fmtCompact, fmtDate, fmtLaunch, fmtMoney, fmtPct } from "@/lib/format";

export type { AdStat };

/** Grid card numbers: spend, sizes and impressions in one line, then CTR and conversions as the two headline figures. */
function Metrics({ stat, resizes }: { stat?: AdStat; resizes: number }) {
  const cpc = stat?.spend !== undefined && stat.clicks ? stat.spend / stat.clicks : undefined;
  const cpa = stat?.spend !== undefined && stat.conversions ? stat.spend / stat.conversions : undefined;
  const line = [
    { Icon: Banknote, label: "Spend", value: stat?.spend === undefined ? "—" : fmtMoney(stat.spend) },
    { Icon: ImageUpscale, label: resizes === 1 ? "1 resize of this ad" : resizes === 0 ? "No resizes of this ad" : `${resizes} resizes of this ad`, value: resizes === 0 ? "No resizes" : `${resizes} ${resizes === 1 ? "resize" : "resizes"}` },
    { Icon: Eye, label: "Impressions", value: stat ? `${fmtCompact(stat.impressions)} impr.` : "—" },
  ];
  return (
    <div className="space-y-4">
      <ul className="pointer-events-none flex flex-wrap items-center gap-x-4 gap-y-0 text-xs text-brand-neutral-750">
        {line.map(({ Icon, label, value }) => (
          <li key={label} className="pointer-events-auto relative z-10"><Tip label={label}><span className="inline-flex items-center gap-2"><Icon aria-hidden className="size-4 text-brand-neutral-650" /><span className="tabular-nums"><span className="sr-only">{label}: </span>{value}</span></span></Tip></li>
        ))}
      </ul>
      <dl className="grid grid-cols-2 gap-4">
        <div>
          <dt className="flex items-center gap-2 text-xs uppercase text-brand-neutral-650"><MousePointerClick aria-hidden className="size-4" />CTR</dt>
          <dd className="m-0 text-2xl font-semibold tabular-nums text-brand-neutral-900">{fmtPct(stat?.ctr)}</dd>
          {cpc !== undefined && <dd className="m-0 text-xs text-brand-neutral-650">{fmtMoney(cpc, 2)} per click</dd>}
        </div>
        <div>
          <dt className="flex items-center gap-2 text-xs uppercase text-brand-neutral-650"><Form aria-hidden className="size-4" />Conversions</dt>
          <dd className="m-0 text-2xl font-semibold tabular-nums text-brand-neutral-900">{stat?.conversions === undefined ? "—" : fmtCompact(stat.conversions)}</dd>
          {cpa !== undefined && <dd className="m-0 text-xs text-brand-neutral-650">{fmtMoney(cpa)} each</dd>}
        </div>
      </dl>
    </div>
  );
}

const PAGE = 48;
const gcd = (a: number, b: number): number => (b ? gcd(b, a % b) : a);
/** `1200×1200` as `1:1`: the exact ratio, or the nearest common one when the size is a few pixels off. */
function ratioOf(w: number, h: number): string {
  const common: [number, number][] = [[1, 1], [4, 5], [5, 4], [4, 3], [3, 4], [16, 9], [9, 16], [2, 3], [3, 2], [191, 100], [1, 4], [4, 1]];
  const near = common.find(([a, b]) => Math.abs(w / h - a / b) < 0.02);
  if (near) return near[0] === 191 ? "1.91:1" : `${near[0]}:${near[1]}`;
  const g = gcd(w, h);
  return w / g > 30 || h / g > 30 ? `${(w / h).toFixed(2)}:1` : `${w / g}:${h / g}`;
}
/** `2026-08-14` as `Aug '26`. */
const shortMonth = (iso: string) => `${fmtDate(iso, { month: "short" })} '${iso.slice(2, 4)}`;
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
  return <div style={{ width: w }} className="overflow-hidden"><AdArt art={ad.art} copy={ad.copy} width={ad.width} height={ad.height} showCta={max > 90} composition={ad.composition} placementKey={ad.placement} imageUrl={ad.imageUrl} placeholder={placeholderFor(ad)} /></div>;
}

const card = () => "rounded-loose border border-brand-neutral-200 bg-white transition-colors hover:border-brand-green-500";

export function Gallery({ tabs, initial, stats, dataPlatforms = [], boosted = [], range = null, quarters = [], initialFilters = {} }: { /** The date range the numbers cover (from the URL), or none for all time. */ range?: DateRange | null; /** Quick buttons for recent quarters. */ quarters?: Quarter[]; /** The page's All ads / By campaign switch, shown on the left of the same row as the Grid / Gallery / List switch. */ tabs?: ReactNode; initial: AdRecord[]; stats: Record<string, AdStat>; /** Platforms that have performance numbers, so an ad without any on one of them is flagged. */ dataPlatforms?: string[]; /** Names of ads that are boosted posts, not paid creative. */ boosted?: string[]; initialFilters?: Partial<AdFilterState> & { layout?: string } }) {
  const ads = initial;
  const [view, setView] = useState<ViewMode>(initialFilters.layout === "gallery" || initialFilters.layout === "list" ? initialFilters.layout : "grid");
  const [limit, setLimit] = useState(PAGE);
  const filters = useAdFilters(ads, stats, initialFilters, () => setLimit(PAGE), { layout: view === "grid" ? "" : view, from: range?.from ?? "", to: range?.to ?? "" });
  const href = (name: string) => adPath({ kind: "gallery" }, name, filters.qs);
  const { clear } = filters;
  // With a date range, only ads that ran in it are listed.
  const shown = useMemo(() => (range ? filters.shown.filter((a) => stats[a.name]) : filters.shown), [filters.shown, range, stats]);
  const router = useRouter();
  const pathname = usePathname();
  const setRange = (r: DateRange | null) => {
    const p = new URLSearchParams(filters.qs);
    p.delete("from"); p.delete("to");
    if (r) { p.set("from", r.from); p.set("to", r.to); }
    router.replace(`${pathname}${p.size ? `?${p}` : ""}`, { scroll: false });
  };

  const resizes = useMemo(() => {
    const sizes = new Map<string, Set<string>>();
    for (const a of ads) { const k = `${a.conceptKey}|${a.platform}`; sizes.set(k, (sizes.get(k) ?? new Set()).add(`${a.width}x${a.height}`)); }
    return (a: AdRecord) => Math.max(0, (sizes.get(`${a.conceptKey}|${a.platform}`)?.size ?? 1) - 1);
  }, [ads]);

  const boostedSet = useMemo(() => new Set(boosted), [boosted]);
  const visible = shown.slice(0, limit);
  const dataGap = (a: AdRecord) => !stats[a.name] && a.status !== "draft" && dataPlatforms.includes(a.platform);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-4">
        {tabs ?? <span />}
        <div suppressHydrationWarning className="seg seg-md" role="group" aria-label="View">
          {([["grid", LayoutGrid, "Grid"], ["gallery", Rows3, "Gallery"], ["list", List, "List"]] as const).map(([v, Icon, label]) => (
            <button key={v} type="button" aria-pressed={view === v} onClick={() => setView(v)} className="seg-item"><Icon className="size-4" aria-hidden /> {label}</button>
          ))}
        </div>
      </div>
      <AdFilterBar ads={ads} filters={filters} range={quarters.length ? { value: range, quarters, onChange: setRange } : undefined} />

      <div className="flex min-h-9 flex-wrap items-center gap-4">
        <p className="text-sm text-brand-neutral-650" aria-live="polite">{shown.length} of {ads.length} ads</p>
        <div className="ml-auto"><Reload /></div>
      </div>

      {shown.length === 0 && <EmptyState title="No ads match these filters" body="Try removing a filter or searching for a different concept." action={<Button variant="outline" onClick={clear}>Clear filters</Button>} />}

      {view === "grid" && (
        <ul className="grid grid-cols-2 gap-4 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-4">
          {visible.map((ad) => (
            <li key={ad.id} className={`group relative flex flex-col gap-4 p-4 ${card()}`}>
              <div className="group/well relative z-10 flex h-56 items-center justify-center rounded-loose bg-brand-neutral-100 p-4">
                <Link href={href(ad.name)} aria-hidden tabIndex={-1} className="absolute inset-0 rounded-loose" />
                <div className="flex h-full w-full items-center justify-center"><AdVisual ad={ad} href={href(ad.name)} height={192} zoomable anchored /></div>
              </div>
              <div className="min-w-0 space-y-2">
                <div className="flex flex-wrap items-baseline justify-between gap-x-2 gap-y-2">
                  <Link href={href(ad.name)} className="min-w-32 flex-1 truncate text-base font-semibold after:absolute after:inset-0 after:z-0 after:rounded-loose after:content-[''] hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-periwinkle-500" title={ad.name}>{creativeName(ad)}{ad.launchedAt && <span className="ml-2 text-sm font-normal text-brand-neutral-650">({shortMonth(ad.launchedAt)})</span>}</Link>
                  <span className="ml-auto inline-flex shrink-0 items-center gap-2 text-xs font-semibold text-brand-neutral-750">{boostedSet.has(ad.name) && <Tip label="Boosted post"><ThumbsUp aria-label="Boosted post" className="size-4 text-brand-neutral-650" /></Tip>}<FormatIcon ad={ad} />{formatKind(ad)}</span>
                </div>
                <p className="flex flex-wrap items-center gap-x-2 gap-y-0 text-xs text-brand-neutral-650"><PlatformBadge platform={ad.platform} /><span aria-hidden>·</span><span className="tabular-nums">{ratioOf(ad.width, ad.height)} ({ad.width}×{ad.height})</span>{ad.tags.funnel && <><span aria-hidden>·</span><Tip label="Funnel stage"><span className="inline-flex items-center gap-2"><Funnel aria-hidden className="size-4" /><span className="sr-only">Funnel stage: </span>{ad.tags.funnel}</span></Tip></>}</p>
              </div>
              <Metrics stat={stats[ad.name]} resizes={resizes(ad)} />
              <div className="mt-auto flex items-center justify-between gap-2 border-t border-brand-neutral-150 pt-4"><StatusChip status={ad.status} /><span className="relative z-10 flex flex-wrap items-center justify-end gap-x-4 gap-y-2"><DataMissing show={dataGap(ad)} /><DamMissing ad={ad} /></span></div>
            </li>
          ))}
        </ul>
      )}

      {view === "gallery" && (
        <ul className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {visible.map((ad) => (
            <li key={ad.id} className={`flex flex-col gap-4 p-4 ${card()}`}>
              <div className="relative flex h-72 items-center justify-center rounded-tight bg-brand-neutral-100 p-4"><AdVisual ad={ad} href={href(ad.name)} max={260} anchored /></div>
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <Link href={href(ad.name)} className="block truncate text-sm font-semibold hover:underline" title={ad.name}>{creativeName(ad)}</Link>
                  <p className="mt-0 text-xs text-brand-neutral-650">{ad.launchedAt ? `launched ${fmtLaunch(ad.launchedAt, ad.launchMonthOnly)}` : "not launched"}{ad.pausedAt ? ` · paused ${fmtDate(ad.pausedAt)}` : ""}</p>
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-x-4 gap-y-0"><FormatIcon ad={ad} /><span className="text-xs tabular-nums text-brand-neutral-650">{ad.width}×{ad.height}</span><PlatformBadge platform={ad.platform} /><span className="text-xs text-brand-neutral-650">{fmtCompact(stats[ad.name]?.impressions ?? 0)} impr · CTR {fmtPct(stats[ad.name]?.ctr)}</span></div>
              <Tags ad={ad} />
              <div className="mt-auto flex items-center justify-between gap-2"><StatusChip status={ad.status} /><span className="flex flex-wrap items-center justify-end gap-x-4 gap-y-2"><DataMissing show={dataGap(ad)} /><DamMissing ad={ad} /></span></div>
            </li>
          ))}
        </ul>
      )}

      {view === "list" && (
        <div className="overflow-x-auto rounded-loose border border-brand-neutral-200 bg-white">
          <table className="w-full min-w-[860px] text-left text-sm">
            <caption className="sr-only">Ads</caption>
            <thead className="border-b border-brand-neutral-200 text-xs text-brand-neutral-650">
              <tr><th className="px-4 py-2 font-medium">Creative</th><th className="px-2 font-medium">Name</th><th className="px-2 font-medium">Platform</th><th className="px-2 font-medium">Launched</th><th className="px-2 text-right font-medium">Impr.</th><th className="px-2 text-right font-medium">CTR</th><th className="px-2 font-medium">Tags</th><th className="px-4 font-medium">Status</th></tr>
            </thead>
            <tbody className="divide-y divide-brand-neutral-150">
              {visible.map((ad) => (
                <tr key={ad.id} className="hover:bg-brand-neutral-50">
                  <td className="px-4 py-2"><Link href={href(ad.name)} aria-label={`Open ${ad.name}`}><Thumb ad={ad} max={56} /></Link></td>
                  <td className="px-2"><Link href={href(ad.name)} className="font-medium hover:underline">{ad.name}</Link><span className="block text-xs text-brand-neutral-650">{ad.campaign}</span><span className="flex flex-wrap items-center gap-x-4 gap-y-2"><DataMissing show={dataGap(ad)} /><DamMissing ad={ad} /></span></td>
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
