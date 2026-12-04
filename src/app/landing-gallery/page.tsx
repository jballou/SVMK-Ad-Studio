import { connection } from "next/server";
import { getDb } from "@/db";
import { LpGrid } from "@/components/landing/LpGrid";
import { EmptyState, PageHeader } from "@/components/ui/primitives";
import { Loadable } from "@/components/ui/loadable";
import { ImportDam } from "@/components/settings/ImportDam";
import { Reload } from "@/components/gallery/FindPictures";
import { totalsByAd } from "@/lib/analytics/aggregate";
import { listLandingLinks } from "@/lib/db/dam";
import { loadWorkspace } from "@/lib/db/workspace";
import { dummySiteStats } from "@/lib/landing/dummy-stats";
import { groupLandingPages, normalizeLpUrl } from "@/lib/landing/links";

export const metadata = { title: "Landing Pages · Ad Studio" };

async function Content() {
  await connection();
  const ws = await loadWorkspace();
  const links = await listLandingLinks(ws.db ?? (await getDb()));
  if (links.length === 0) return <EmptyState title="No landing pages yet" body="Landing pages come from the Copy & LP Repository tab of the DAM sheet. Reload it to bring them in." />;
  const pages = groupLandingPages(links, ws.ads, totalsByAd(ws.daily));
  return <LpGrid pages={pages.map((p) => ({ key: p.key, url: p.url, title: p.title, host: normalizeLpUrl(p.url), ads: p.ads.length, platforms: p.platforms, impressions: p.totals.impressions, spend: p.totals.spend, conversions: p.totals.conversions, site: ws.dummy ? dummySiteStats(p.key, p.ads.length, p.totals.clicks) : undefined }))} />;
}

export default function LandingGalleryPage() {
  return (
    <>
      <PageHeader title="Landing Pages" description="Every landing page, with the ads that send people to it. The inverse of the Ad gallery." actions={<><Reload /><ImportDam /></>} />
      <Loadable><Content /></Loadable>
    </>
  );
}
