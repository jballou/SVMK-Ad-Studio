import Link from "next/link";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { ChevronLeft, CircleBounce, ExternalLink, File, Form, Road, UserPlus } from "lucide-react";
import { getDb } from "@/db";
import { AdThumb } from "@/components/ads/AdThumb";
import { PlatformBadge, StatusChip } from "@/components/ads/badges";
import { LpShot } from "@/components/landing/LpShot";
import { Card, PageHeader, Stat } from "@/components/ui/primitives";
import { Loadable } from "@/components/ui/loadable";
import { totalsByAd } from "@/lib/analytics/aggregate";
import { listLandingLinks, lpSiteTotals } from "@/lib/db/dam";
import { loadWorkspace } from "@/lib/db/workspace";
import { fmtCompact, fmtMoney } from "@/lib/format";
import { siteStats } from "@/lib/landing/dummy-stats";
import { adPath, carriedQuery } from "@/lib/ads/origin";
import { groupLandingPages, lpSitePath, normalizeLpUrl } from "@/lib/landing/links";

export const metadata = { title: "Landing Page · Ad Studio" };

async function Content({ params, searchParams }: { params: Promise<{ key: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  await connection();
  const { key } = await params;
  const qs = carriedQuery(await searchParams);
  const ws = await loadWorkspace();
  const links = await listLandingLinks(ws.db ?? (await getDb()));
  const totals = totalsByAd(ws.daily);
  const page = groupLandingPages(links, ws.ads, totals).find((p) => p.key === key);
  if (!page) notFound();
  const ads = [...page.ads].sort((a, b) => (totals.get(b.name)?.spend ?? 0) - (totals.get(a.name)?.spend ?? 0) || a.name.localeCompare(b.name));
  const sp = lpSitePath(page.url);
  const site = siteStats(page.key, ads.length, page.totals.clicks, sp ? (await lpSiteTotals(ws.db ?? (await getDb()))).get(sp) : undefined, ws.dummy);
  return (
    <>
      <Link href={qs ? `/landing-gallery?${qs}` : "/landing-gallery"} className="mb-4 inline-flex items-center gap-2 text-sm text-muted hover:text-ink"><ChevronLeft aria-hidden className="size-4" /> Landing Pages</Link>
      <PageHeader title={page.title} description={normalizeLpUrl(page.url)} actions={<a href={page.url} target="_blank" rel="noreferrer" className="inline-flex items-center gap-2 text-sm underline"><ExternalLink aria-hidden className="size-4" /> Open page</a>} />
      <div className="grid gap-6 xl:grid-cols-[minmax(0,7fr)_minmax(0,3fr)]">
        <div className="min-w-0 space-y-6">
          <Card className="overflow-hidden !rounded-tight p-0"><LpShot url={page.url} title={page.title} width={1200} className="w-full" /></Card>
          <p className="-mt-4 text-xs text-muted">Screenshot of the live page, taken by a third-party service. Some pages block it.</p>
          <Card title="Ads linking here" description={`${ads.length.toLocaleString("en-US")} ads send people to this page`} padded={false}>
            {ads.length === 0 ? <p className="p-6 text-sm text-muted">No ads in the gallery match this page yet.</p> : (
              <ul className="divide-y divide-line">
                {ads.map((a) => {
                  const t = totals.get(a.name);
                  return (
                    <li key={a.name}>
                      <Link href={adPath({ kind: "landing", key: page.key }, a.name, qs)} className="flex items-center gap-4 px-6 py-4 hover:bg-brand-neutral-100">
                        <AdThumb ad={a} />
                        <span className="min-w-0 flex-1">
                          <span className="block truncate text-sm font-medium text-ink">{a.name}</span>
                          <span className="mt-2 flex flex-wrap items-center gap-2"><PlatformBadge platform={a.platform} /><StatusChip status={a.status} /></span>
                        </span>
                        {t && t.impressions > 0 && <span className="shrink-0 text-right text-xs tabular-nums text-muted">{fmtCompact(t.impressions)} impr.<br />{fmtMoney(t.spend)} · {t.conversions.toLocaleString("en-US")} conv.</span>}
                      </Link>
                    </li>
                  );
                })}
              </ul>
            )}
          </Card>
        </div>

        <div className="min-w-0 space-y-6">
          <section aria-labelledby="ad-stats" className="space-y-2">
            <h2 id="ad-stats" className="text-sm font-semibold text-ink">From the ads</h2>
            <div className="grid grid-cols-2 gap-2">
              <Stat dense label="Ads" value={ads.length.toLocaleString("en-US")} />
              <Stat dense label="Impressions" value={fmtCompact(page.totals.impressions)} />
              <Stat dense label="Spend" value={fmtMoney(page.totals.spend)} />
              <Stat dense label="Conversions" value={page.totals.conversions.toLocaleString("en-US")} />
            </div>
          </section>
          {site && (
            <section aria-labelledby="site-stats" className="space-y-2">
              <h2 id="site-stats" className="text-sm font-semibold text-ink">On the page</h2>
              <div className="grid grid-cols-2 gap-2">
                {([["Traffic", Road, site.traffic, ""], ["Page views", File, site.pageViews, ""], ["Bounce rate", CircleBounce, site.bounceRate, "%"], ["Account sign-ups", UserPlus, site.signups, ""], ["Lead / form fills", Form, site.formFills, ""]] as const).map(([label, icon, s, unit]) => (
                  <Stat dense key={label} icon={icon} label={label} value={s ? (unit ? `${s.value}${unit}` : fmtCompact(s.value)) : "—"} sub={s ? (s.sample ? "Sample data" : "Amplitude") : "Not uploaded"} />
                ))}
              </div>
            </section>
          )}
          {page.geos.length > 0 && <p className="text-sm text-muted">Markets: {page.geos.join(", ")}</p>}
        </div>
      </div>
    </>
  );
}

export default function LandingPageDetail({ params, searchParams }: { params: Promise<{ key: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  return <Loadable><Content params={params} searchParams={searchParams} /></Loadable>;
}
