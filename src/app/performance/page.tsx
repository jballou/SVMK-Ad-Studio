import { connection } from "next/server";
import { AdRow } from "@/components/ads/AdRow";
import { LineChart } from "@/components/charts/LineChart";
import { FilterBar } from "@/components/ui/filter-bar";
import { Card, EmptyState, Stat } from "@/components/ui/primitives";
import { RangePicker } from "@/components/ui/range-picker";
import { inRange, pctChange, rates, sumPoints, totalsByAd } from "@/lib/analytics/aggregate";
import { METRICS, SLICES, conversionTypes, sliceTotals, videoTotals, weeklyBy, type Metric, type Slice } from "@/lib/analytics/overview";
import { labelFor } from "@/lib/metrics/conversions";
import { HBar } from "@/components/charts/HBar";
import Link from "next/link";
import { fmtKpi, kpiForStage, rankByStageKpi, STAGE_KPIS } from "@/lib/analytics/kpi";
import { customBounds, parseRange, rangeBounds } from "@/lib/analytics/range";
import { loadWorkspace } from "@/lib/db/workspace";
import { NoData, noDataReason } from "@/components/ui/no-data";
import { fmtCompact, fmtMoney, fmtPct } from "@/lib/format";
import type { PlatformKey } from "@/lib/specs/platforms";
import { PLATFORM_COLOR, PLATFORM_LABEL } from "@/lib/ui/colors";
import { platformKeys } from "@/lib/specs/platforms";
import { Loadable } from "@/components/ui/loadable";

export const metadata = { title: "Performance · Ad Studio" };
const MIN_IMPRESSIONS = 20_000;

type Search = { range?: string; platform?: string; from?: string; to?: string; metric?: string; by?: string };

async function Content({ searchParams }: { searchParams: Promise<Search> }) {
  await connection();
  const [q, ws] = await Promise.all([searchParams, loadWorkspace()]);
  const empty = noDataReason(ws);
  if (empty) return <NoData reason={empty} />;
  const range = parseRange(q.range);
  const platform = q.platform && q.platform in PLATFORM_LABEL ? (q.platform as PlatformKey) : undefined;
  const metric = (METRICS.find((m) => m.key === q.metric)?.key ?? "spend") as Metric;
  const by = (SLICES.find((x) => x.key === q.by)?.key ?? "platform") as Slice;
  const custom = customBounds(q.from, q.to);
  const b = custom ?? rangeBounds(range, ws.asOf);
  const inPlatform = (name: string) => !platform || ws.adsByName.get(name)?.platform === platform;
  const pts = inRange(ws.daily, b.from, b.to).filter((d) => inPlatform(d.adName));
  const prevPts = b.prevFrom ? inRange(ws.daily, b.prevFrom, b.prevTo!).filter((d) => inPlatform(d.adName)) : [];
  const cur = sumPoints(pts);
  const prev = sumPoints(prevPts);
  const rc = rates(cur);
  const rp = rates(prev);

  const totals = totalsByAd(pts);
  const ads = ws.ads.filter((a) => !platform || a.platform === platform);
  const ranked = rankByStageKpi(ads, totals, MIN_IMPRESSIONS);
  const byStage = STAGE_KPIS.map((k) => k.stage).concat("Untagged")
    .map((stage) => ({ stage, kpi: kpiForStage(stage === "Untagged" ? undefined : stage), rows: ranked.filter((r) => (r.ad.tags.funnel ? r.kpi.stage : "Untagged") === stage) }))
    .filter((g, i, all) => g.rows.length > 0 && all.findIndex((x) => x.stage === g.stage) === i);

  const platforms = platformKeys().filter((p) => !platform || p === platform);
  const metricDef = METRICS.find((m) => m.key === metric)!;
  const trend = weeklyBy(pts, (d) => ws.adsByName.get(d.adName)?.platform, metric)
    .filter((x) => platforms.includes(x.name as PlatformKey) && x.points.length)
    .map((x) => ({ name: PLATFORM_LABEL[x.name as PlatformKey], color: PLATFORM_COLOR[x.name as PlatformKey], points: x.points }));
  const hasPrev = prevPts.length > 0;
  const extra = { platform, from: undefined, to: undefined, metric: q.metric, by: q.by };
  const keep = (over: Record<string, string>) => {
    const u = new URLSearchParams();
    for (const [k, v] of Object.entries({ range: q.range, platform: q.platform, from: q.from, to: q.to, metric: q.metric, by: q.by, ...over })) if (v) u.set(k, v);
    return `/performance?${u}`;
  };
  const rows = sliceTotals(pts, ws.adsByName, by);
  const topRows = rows.slice(0, 12), otherRows = rows.slice(12);
  const maxSpend = Math.max(...rows.map((r) => r.totals.spend), 1);
  const convTypes = conversionTypes(pts);
  const video = videoTotals(pts);
  const prevCpm = rp.cpm, prevCpc = rp.cpc;
  const link = (by2: Slice, key: string) => by2 === "platform" ? `/gallery?platform=${key}` : by2 === "topic" && key !== "Not set" ? `/gallery?${new URLSearchParams({ topic: key })}` : by2 === "type" && key !== "Not set" ? `/gallery?${new URLSearchParams({ type: key })}` : by2 === "funnel" && key !== "Not set" ? `/gallery?${new URLSearchParams({ funnel: key })}` : undefined;
  const withData = new Set(pts.map((d) => d.adName)).size;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <FilterBar basePath="/performance" platform={platform} from={custom?.from} to={custom?.to} />
        {!custom && <RangePicker current={range} basePath="/performance" extra={extra} />}
      </div>
      <p className="text-sm text-brand-neutral-650">
        {platform ? `${PLATFORM_LABEL[platform]} only. ` : ""}{custom ? `${custom.from} to ${custom.to}. ` : ""}
        {withData} {withData === 1 ? "ad" : "ads"} with data in this range. {hasPrev ? "Changes compare with the previous period of the same length." : "No earlier period to compare with."}
      </p>
      <div className="grid grid-cols-2 gap-4 md:grid-cols-4">
        <Stat dense label="Spend" value={fmtMoney(cur.spend)} delta={hasPrev ? pctChange(cur.spend, prev.spend) : undefined} />
        <Stat dense label="Impressions" value={fmtCompact(cur.impressions)} delta={hasPrev ? pctChange(cur.impressions, prev.impressions) : undefined} />
        <Stat dense label="Clicks" value={fmtCompact(cur.clicks)} delta={hasPrev ? pctChange(cur.clicks, prev.clicks) : undefined} />
        <Stat dense label="Conversions" value={fmtCompact(cur.conversions)} delta={hasPrev ? pctChange(cur.conversions, prev.conversions) : undefined} />
        <Stat dense label="CTR" value={fmtPct(rc.ctr)} delta={hasPrev ? pctChange(rc.ctr, rp.ctr) : undefined} />
        <Stat dense label="CPC" value={rc.cpc === undefined ? "—" : fmtMoney(rc.cpc, 2)} delta={hasPrev ? pctChange(rc.cpc, prevCpc) : undefined} goodWhen="down" />
        <Stat dense label="CPM" value={rc.cpm === undefined ? "—" : fmtMoney(rc.cpm, 2)} delta={hasPrev ? pctChange(rc.cpm, prevCpm) : undefined} goodWhen="down" />
        <Stat dense label="Cost per conversion" value={rc.cpa === undefined ? "—" : fmtMoney(rc.cpa, 2)} delta={hasPrev ? pctChange(rc.cpa, rp.cpa) : undefined} goodWhen="down" />
      </div>

      <Card title={`Weekly ${metricDef.label.toLowerCase()}${platform ? `, ${PLATFORM_LABEL[platform]}` : " by platform"}`} actions={
        <div role="group" aria-label="Metric" suppressHydrationWarning className="seg">
          {METRICS.map((m) => <Link key={m.key} href={keep({ metric: m.key })} aria-current={m.key === metric ? "true" : undefined} className="seg-item">{m.label}</Link>)}
        </div>
      }>
        {trend.length ? <LineChart label={`Weekly ${metricDef.label.toLowerCase()} by platform`} unit={metricDef.unit} series={trend} area={metric === "spend" || metric === "impressions"} /> : <p className="text-sm text-brand-neutral-650">Not enough weeks of data in this range to draw a trend.</p>}
      </Card>

      <Card title={`Where it goes, by ${SLICES.find((x) => x.key === by)!.label.toLowerCase()}`} padded={false} description="Spend and efficiency for every value of the dimension. An ad with several ICPs or geos counts toward each." actions={
        <div role="group" aria-label="Break down by" suppressHydrationWarning className="seg">
          {SLICES.map((x) => <Link key={x.key} href={keep({ by: x.key })} aria-current={x.key === by ? "true" : undefined} className="seg-item">{x.label}</Link>)}
        </div>
      }>
        {rows.length === 0 ? <p className="p-6 text-sm text-brand-neutral-650">No spend in this range.</p> : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="text-xs text-muted"><tr><th className="px-6 py-2 font-medium">{SLICES.find((x) => x.key === by)!.label}</th><th className="px-4 py-2 font-medium">Spend</th><th className="px-4 py-2 text-right font-medium">Ads</th><th className="px-4 py-2 text-right font-medium">Impr.</th><th className="px-4 py-2 text-right font-medium">CTR</th><th className="px-4 py-2 text-right font-medium">CPC</th><th className="px-4 py-2 text-right font-medium">Conv.</th><th className="px-6 py-2 text-right font-medium">Cost / conv.</th></tr></thead>
              <tbody>
                {topRows.map((r) => {
                  const rr = rates(r.totals), href = link(by, r.key);
                  const name = by === "platform" ? PLATFORM_LABEL[r.key as PlatformKey] ?? r.key : r.key;
                  return (
                    <tr key={r.key} className="border-t border-line">
                      <td className="px-6 py-2 font-medium text-ink">{href ? <Link href={href} className="hover:underline">{name}</Link> : name}</td>
                      <td className="min-w-48 px-4 py-2"><span className="flex items-center gap-2"><span className="h-2 flex-1 overflow-hidden rounded-round bg-brand-neutral-150"><span className="block h-full rounded-round bg-brand-green-600" style={{ width: `${Math.max(2, (r.totals.spend / maxSpend) * 100)}%` }} /></span><span className="w-20 text-right tabular-nums">{fmtMoney(r.totals.spend)}</span></span></td>
                      <td className="px-4 py-2 text-right tabular-nums text-muted">{r.ads}</td>
                      <td className="px-4 py-2 text-right tabular-nums">{fmtCompact(r.totals.impressions)}</td>
                      <td className="px-4 py-2 text-right tabular-nums">{fmtPct(rr.ctr)}</td>
                      <td className="px-4 py-2 text-right tabular-nums">{rr.cpc === undefined ? "—" : fmtMoney(rr.cpc, 2)}</td>
                      <td className="px-4 py-2 text-right tabular-nums">{fmtCompact(r.totals.conversions)}</td>
                      <td className="px-6 py-2 text-right tabular-nums">{rr.cpa === undefined ? "—" : fmtMoney(rr.cpa, 2)}</td>
                    </tr>
                  );
                })}
                {otherRows.length > 0 && <tr className="border-t border-line text-muted"><td className="px-6 py-2">{otherRows.length} more</td><td className="px-4 py-2 tabular-nums">{fmtMoney(otherRows.reduce((a, r) => a + r.totals.spend, 0))}</td><td colSpan={6} /></tr>}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      {(convTypes.length > 0 || video.reporting > 0) && (
        <div className="grid gap-6 lg:grid-cols-2">
          {convTypes.length > 0 && (
            <Card title="Conversions by type" description="The conversion types reports carry. MQLs, enterprise leads and audience purchases overlap with sign-ups, so don't add them up.">
              <HBar label="Conversions by type" items={convTypes.slice(0, 8).map((c) => ({ label: labelFor(c.key), value: c.value }))} format={(n) => fmtCompact(n)} />
            </Card>
          )}
          {video.reporting > 0 && (
            <Card title="Video" description={`From ${video.ads} ${video.ads === 1 ? "ad" : "ads"} whose reports include video plays.`}>
              <div className="grid grid-cols-3 gap-4">
                <Stat dense label="Plays started" value={fmtCompact(video.starts)} />
                <Stat dense label="Completed" value={fmtCompact(video.completions)} />
                <Stat dense label="Completion rate" value={video.rate === undefined ? "—" : fmtPct(video.rate)} />
              </div>
            </Card>
          )}
        </div>
      )}

      <div>
        <h2 className="text-base font-semibold text-brand-neutral-900">Top performers by funnel stage</h2>
        <p className="mt-0 text-sm text-brand-neutral-650">Each stage is judged on its own KPI, min {fmtCompact(MIN_IMPRESSIONS)} impressions. Not final: confirm with channel leads once 2027 strategy is set.</p>
      </div>
      {byStage.length === 0 ? <EmptyState title="No ads with enough data" body="Try a longer date range or another platform." /> : (
        <div className="grid gap-6 lg:grid-cols-2">
          {byStage.map(({ stage, kpi, rows }) => (
            <Card key={stage} title={stage} description={`${kpi.label}, ${kpi.direction === "lower" ? "lower is better" : "higher is better"}${kpi.note ? `. ${kpi.note}` : ""}`} padded={false}>
              <ul className="divide-y divide-brand-neutral-150">
                {rows.slice(0, 3).map(({ ad, value }) => <li key={ad.id}><AdRow ad={ad} showStatus right={<span className="text-right text-sm tabular-nums"><span className="font-semibold text-brand-green-600">{fmtKpi(kpi.metric, value)}</span><span className="block text-xs text-brand-neutral-650">{kpi.label}</span></span>} /></li>)}
              </ul>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}

export default function Overview({ searchParams }: { searchParams: Promise<Search> }) {
  return <Loadable><Content searchParams={searchParams} /></Loadable>;
}
