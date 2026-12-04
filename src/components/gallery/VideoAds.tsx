"use client";

import Link from "next/link";
import { AdArt } from "@/components/ads/AdArt";
import { FormatIcon, PlatformBadge } from "@/components/ads/badges";
import { Reload } from "@/components/gallery/FindPictures";
import { AdFilterBar, useAdFilters, type AdFilterState, type AdStat } from "@/components/gallery/AdFilters";
import { EmptyState } from "@/components/ui/primitives";
import { adPath } from "@/lib/ads/origin";
import type { AdRecord } from "@/lib/ads/types";

const WELL = 200;
const tile = "rounded-loose border border-brand-neutral-200 bg-white p-4 transition-colors hover:border-brand-green-500";
const well = "flex items-center justify-center overflow-hidden rounded-tight bg-brand-neutral-100";

/** The Video Gallery's ads, with the same search, filters and sort as the Ad gallery (minus Media, since everything here is video). */
export function VideoAds({ ads, stats, initial }: { ads: AdRecord[]; stats: Record<string, AdStat>; initial?: Partial<AdFilterState> }) {
  const filters = useAdFilters(ads, stats, initial);
  const { shown, active, clear } = filters;
  return (
    <section aria-labelledby="video-ads" className="space-y-4">
      <AdFilterBar ads={ads} filters={filters} showMedia={false} />
      <div className="flex min-h-9 flex-wrap items-center gap-4">
        <h2 id="video-ads" className="text-sm font-normal text-brand-neutral-650" aria-live="polite">{active ? `${shown.length} of ${ads.length}` : ads.length} video ads</h2>
        <div className="ml-auto"><Reload /></div>
      </div>
      {shown.length ? (
        <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
          {shown.map((a) => (
            <li key={a.id}>
              <Link href={adPath({ kind: "video" }, a.name, filters.qs)} className={`${tile} flex flex-col gap-4`}>
                <div className={well} style={{ height: WELL }}>
                  <div style={{ width: `min(100%, ${Math.round(WELL * (a.width / a.height))}px)` }} className="overflow-hidden"><AdArt art={a.art} copy={a.copy} width={a.width} height={a.height} showCta composition={a.composition} placementKey={a.placement} imageUrl={a.imageUrl} /></div>
                </div>
                <div className="min-w-0 space-y-2">
                  <p className="break-words text-sm font-medium">{a.campaign || a.conceptKey}</p>
                  <div className="flex flex-wrap items-center gap-2 text-xs text-muted">
                    <FormatIcon ad={a} /><PlatformBadge platform={a.platform} /><span>{a.width}×{a.height}</span>
                  </div>
                </div>
              </Link>
            </li>
          ))}
        </ul>
      ) : active ? <EmptyState title="No video ads match these filters" body="Try removing a filter or searching for a different concept." action={<button type="button" className="btn btn-sm btn-secondary" onClick={clear}>Clear filters</button>} /> : <p className="text-sm text-muted">No video, CTV or streaming ads yet.</p>}
    </section>
  );
}
