"use client";

import { creativeName } from "@/lib/ads/names";
import Link from "next/link";
import { AdVisual } from "@/components/gallery/AdVisual";
import { DamMissing, FormatIcon, PlatformBadge } from "@/components/ads/badges";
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
            <li key={a.id} className="flex">
              <div className={`${tile} flex w-full flex-col gap-4`}>
                <div className={`${well} relative`} style={{ height: WELL }}>
                  <AdVisual ad={a} href={adPath({ kind: "video" }, a.name, filters.qs)} height={WELL} anchored />
                </div>
                <Link href={adPath({ kind: "video" }, a.name, filters.qs)} className="block min-w-0 space-y-2">
                  <p className="break-words text-sm font-medium hover:underline">{creativeName(a)}</p>
                  {/* The warning sits at the right of this row; if the details run into it, they fade out instead of wrapping. */}
                  <div className="flex items-center gap-2 text-xs text-muted">
                    <div className="flex min-w-0 flex-1 items-center gap-2 overflow-hidden whitespace-nowrap [-webkit-mask-image:linear-gradient(to_right,#000_calc(100%-24px),transparent)] [mask-image:linear-gradient(to_right,#000_calc(100%-24px),transparent)]">
                      <FormatIcon ad={a} /><PlatformBadge platform={a.platform} /><span>{a.width}×{a.height}</span>
                    </div>
                    <span className="shrink-0"><DamMissing ad={a} /></span>
                  </div>
                </Link>
              </div>
            </li>
          ))}
        </ul>
      ) : active ? <EmptyState title="No video ads match these filters" body="Try removing a filter or searching for a different concept." action={<button type="button" className="btn btn-sm btn-secondary" onClick={clear}>Clear filters</button>} /> : <p className="text-sm text-muted">No video, CTV or streaming ads yet.</p>}
    </section>
  );
}
