import { after, connection } from "next/server";
import { customPlatforms, specOverrides } from "@/lib/specs/platforms";
import { PlatformRegistry } from "@/components/ui/platform-registry";
import { Gallery, type AdStat } from "@/components/gallery/Gallery";
import { PageHeader } from "@/components/ui/primitives";
import { rates, totalsByAd } from "@/lib/analytics/aggregate";
import { dateRangeParams, recentQuarters } from "@/lib/analytics/range";
import { adTotalsInRange } from "@/lib/analytics/range-stats";
import { loadWorkspace } from "@/lib/db/workspace";
import { getPeriodMetrics, periodTotalsByAd } from "@/lib/db/periods";
import { getDb } from "@/db";
import { boostedAdNames } from "@/lib/db/boosted";
import { groupByCampaign, listCampaignIndex } from "@/lib/db/dam";
import { CampaignGallery } from "@/components/gallery/CampaignGallery";
import { EmptyState } from "@/components/ui/primitives";
import { ImportDam } from "@/components/settings/ImportDam";
import Link from "next/link";
import { Reload } from "@/components/gallery/FindPictures";
import { Loadable } from "@/components/ui/loadable";

export const metadata = { title: "Ad gallery · Ad Studio" };

function ViewNav({ view }: { view: "all" | "campaigns" }) {
  const item = (href: string, label: string, on: boolean) => <Link href={href} aria-current={on ? "page" : undefined} className="seg-item">{label}</Link>;
  return <nav suppressHydrationWarning aria-label="Gallery view" className="seg seg-md w-fit">{item("/gallery", "All ads", view === "all")}{item("/gallery?view=campaigns", "By campaign", view === "campaigns")}</nav>;
}

function ViewTabs({ view }: { view: "all" | "campaigns" }) {
  return (
    <div className="mb-4 flex flex-wrap items-center justify-between gap-4">
      <ViewNav view={view} />
      {view === "campaigns" && <Reload />}
    </div>
  );
}

async function Content({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  await connection();
  // Speech is read by Reload, not on every visit: the speech reader and the picture reader together ran the server out of memory.
  after(() => import("@/lib/ads/ad-text").then((m) => m.warmAdText()).catch(() => {}));
  const [params, ws] = await Promise.all([searchParams, loadWorkspace()]);
  if (params.view === "campaigns") {
    const index = await listCampaignIndex(ws.db ?? (await getDb()));
    if (!index.length) return <><ViewTabs view="campaigns" /><EmptyState title="No Campaign Index yet" body="Import the Campaign Index and Ad Repository tabs from the DAM sheet to browse ads by campaign." action={<ImportDam />} /></>;
    return <><ViewTabs view="campaigns" /><CampaignGallery groups={groupByCampaign(index, ws.ads)} /></>;
  }
  const stats: Record<string, AdStat> = {};
  const db = ws.db ?? (await getDb());
  // Ads with only weekly, monthly or quarterly numbers (a Meta export, say) still have data.
  const periodPoints = await getPeriodMetrics(db);
  const range = dateRangeParams(params.from, params.to) ?? null;
  const quarters = recentQuarters(new Date().toISOString().slice(0, 10));
  const dataPlatforms = [...new Set([...ws.daily.map((d) => ws.adsByName.get(d.adName)?.platform), ...periodPoints.map((p) => p.platform)].filter((p): p is string => !!p))];
  if (range) {
    for (const [name, t] of adTotalsInRange(ws.daily, periodPoints, range.from, range.to)) stats[name] = { impressions: t.impressions, ctr: rates(t).ctr, spend: t.spend, clicks: t.clicks, conversions: t.conversions };
  } else {
    for (const [name, t] of totalsByAd(ws.daily)) stats[name] = { impressions: t.impressions, ctr: rates(t).ctr, spend: t.spend, clicks: t.clicks, conversions: t.conversions };
    for (const [name, t] of Object.entries(periodTotalsByAd(periodPoints))) if (!stats[name]) stats[name] = { impressions: t.impressions, ctr: rates(t).ctr, spend: t.spend, clicks: t.clicks, conversions: t.conversions };
  }
  const boosted = await boostedAdNames(ws.db ?? (await getDb()));
  return <><PlatformRegistry platforms={customPlatforms()} overrides={specOverrides()} /><Gallery tabs={<ViewNav view="all" />} initial={ws.ads} stats={stats} dataPlatforms={dataPlatforms} boosted={boosted} range={range} quarters={quarters} initialFilters={{ q: params.q, topic: params.topic, type: params.type, platform: params.platform, media: params.media, status: params.status, persona: params.persona, funnel: params.funnel, geo: params.geo, data: params.data, sort: params.sort, layout: params.layout }} /></>;
}

export default function GalleryPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  return (
    <>
      <PageHeader title="Ad gallery" />
      <Loadable>
        <Content searchParams={searchParams} />
      </Loadable>
    </>
  );
}
