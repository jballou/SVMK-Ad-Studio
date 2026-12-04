"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { CircleBounce, Eye, Images, Road, Search, UserPlus } from "lucide-react";
import { LpShot } from "@/components/landing/LpShot";
import { EmptyState } from "@/components/ui/primitives";
import type { LpSiteStats } from "@/lib/landing/dummy-stats";
import { fmtCompact, fmtMoney } from "@/lib/format";

export interface LpCardData { key: string; url: string; title: string; host: string; ads: number; platforms: string[]; impressions: number; spend: number; conversions: number; site?: LpSiteStats }

/** Landing pages as cards: a picture of the page, how many ads send people there, and what they delivered. */
export function LpGrid({ pages }: { pages: LpCardData[] }) {
  const [q, setQ] = useState("");
  const shown = useMemo(() => {
    const n = q.trim().toLowerCase();
    return n ? pages.filter((p) => `${p.title} ${p.url} ${p.platforms.join(" ")}`.toLowerCase().includes(n)) : pages;
  }, [pages, q]);
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <label className="relative block w-full max-w-sm">
          <span className="sr-only">Search landing pages</span>
          <Search aria-hidden className="pointer-events-none absolute left-4 top-1/2 size-4 -translate-y-1/2 text-muted" />
          <input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search page or platform" className="h-10 w-full rounded-tight border border-control bg-card pl-10 pr-4 text-sm text-ink" />
        </label>
        <p className="text-sm text-muted">{shown.length} of {pages.length} landing pages</p>
      </div>
      {shown.length === 0 ? <EmptyState title="No landing pages match" body="Try a different search." /> : (
        <ul className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4">
          {shown.map((p) => (
            <li key={p.key} className="card overflow-hidden">
              <Link href={`/landing-gallery/${p.key}`} className="block focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-periwinkle-500">
                <LpShot url={p.url} title={p.title} width={600} crop={750} className="aspect-[4/5] w-full border-b border-line" />
                <div className="space-y-2 p-4">
                  <p className="truncate text-sm font-semibold text-ink" title={p.title}>{p.title}</p>
                  <p className="truncate text-xs text-muted" title={p.url}>{p.host}</p>
                  <p className="flex items-center gap-2 text-xs text-muted"><Images aria-hidden className="size-3.5" /> {p.ads.toLocaleString("en-US")} ads · {p.platforms.length} platform{p.platforms.length === 1 ? "" : "s"}</p>
                  {p.impressions > 0 && <p className="flex items-center gap-2 text-xs text-muted"><Eye aria-hidden className="size-3.5" /> {fmtCompact(p.impressions)} · {fmtMoney(p.spend)} · {p.conversions.toLocaleString("en-US")} conv.</p>}
                  {p.site && <p className="flex items-center gap-4 text-xs text-muted"><span className="flex items-center gap-2" title="Traffic"><Road aria-hidden className="size-3.5" />{fmtCompact(p.site.traffic)}</span><span className="flex items-center gap-2" title="Bounce rate"><CircleBounce aria-hidden className="size-3.5" />{p.site.bounceRate}%</span><span className="flex items-center gap-2" title="Account sign-ups"><UserPlus aria-hidden className="size-3.5" />{p.site.signups.toLocaleString("en-US")}</span></p>}
                </div>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
