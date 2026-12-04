import { connection } from "next/server";
import { getDb } from "@/db";
import { LpGrid } from "@/components/landing/LpGrid";
import { EmptyState, PageHeader } from "@/components/ui/primitives";
import { Loadable } from "@/components/ui/loadable";
import { Reload } from "@/components/gallery/FindPictures";
import { totalsByAd } from "@/lib/analytics/aggregate";
import { listLandingLinks, lpSiteTotals } from "@/lib/db/dam";
import { loadWorkspace } from "@/lib/db/workspace";
import { siteStats } from "@/lib/landing/dummy-stats";
import { groupLandingPages, lpSitePath, normalizeLpUrl } from "@/lib/landing/links";

export const metadata = { title: "Landing Pages · Ad Studio" };

async function Content({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  await connection();
  const params = await searchParams;
  const ws = await loadWorkspace();
  const links = await listLandingLinks(ws.db ?? (await getDb()));
  if (links.length === 0) return <EmptyState title="No landing pages yet" body="Landing pages come from the Copy & LP Repository tab of the DAM sheet. Reload reads the sheet and fills this in." action={<Reload />} />;
  const real = await lpSiteTotals(ws.db ?? (await getDb()));
  const pages = groupLandingPages(links, ws.ads, totalsByAd(ws.daily));
  return <LpGrid initial={{ q: params.q, platform: params.platform, sort: params.sort }} pages={pages.map((p) => ({ key: p.key, url: p.url, title: p.title, host: normalizeLpUrl(p.url), ads: p.ads.length, platforms: p.platforms, impressions: p.totals.impressions, spend: p.totals.spend, conversions: p.totals.conversions, site: siteStats(p.key, p.ads.length, p.totals.clicks, real.get(lpSitePath(p.url) ?? ""), ws.dummy) ?? undefined }))} />;
}

export default function LandingGalleryPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  return (
    <>
      <PageHeader title="Landing Pages" />
      <Loadable><Content searchParams={searchParams} /></Loadable>
    </>
  );
}
