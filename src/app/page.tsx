import Link from "next/link";
import { connection } from "next/server";
import { AlertTriangle } from "lucide-react";
import { BandChip, PlatformBadge, UnscoredChip, formatKind } from "@/components/ads/badges";
import { HBar } from "@/components/charts/HBar";
import { LineChart } from "@/components/charts/LineChart";
import { Sparkline } from "@/components/charts/Sparkline";
import { UploadPerformance } from "@/components/scorecards/UploadPerformance";
import { Card, PageHeader } from "@/components/ui/primitives";
import { Filters } from "@/components/dashboard/Filters";
import { WinnerSections } from "@/components/dashboard/Winners";
import { buildWinners } from "@/lib/analytics/winners";
import { derive } from "@/lib/metrics/csv";
import { inRange, performanceIndex, rates, shiftDate, totalsByAd, weeklySeries } from "@/lib/analytics/aggregate";
import { fatigueReport } from "@/lib/analytics/fatigue";
import { scoreAll } from "@/lib/analytics/scorecards";
import { periodFor } from "@/lib/db/repo";
import { loadChecks } from "@/lib/scorecard/load";
import { loadWorkspace } from "@/lib/db/workspace";
import { NoData, noDataReason } from "@/components/ui/no-data";
import { fmtDate, fmtMoney, fmtPct } from "@/lib/format";
import { platformLabel } from "@/lib/specs/platforms";
import { BAND_LABEL, type Band } from "@/lib/scorecard/score";
import { platformKeys } from "@/lib/specs/platforms";
import { PLATFORM_COLOR, PLATFORM_LABEL } from "@/lib/ui/colors";
import { Loadable } from "@/components/ui/loadable";

export const metadata = { title: "Dashboard · Ad Studio" };

async function Content() {
  await connection();
  const ws = await loadWorkspace();
  const empty = noDataReason(ws);
  if (empty) return <><PageHeader title="Dashboard" /><NoData reason={empty} /></>;
  const { ads, daily, pointsByAd, benchmarks, today, asOf, adsByName } = ws;
  const totals = totalsByAd(daily);
  const { merged: checks } = await loadChecks(ws.db, ws.ads, periodFor(today));
  const cards = scoreAll(ads, totals, benchmarks, checks, today, ws.gate);

  const live = ads.filter((a) => a.status === "live");
  const fatigue = fatigueReport(ads, pointsByAd, asOf);

  const ranked = ads
    .filter((a) => a.status !== "draft" && cards.get(a.name)?.state === "scored")
    .map((a) => ({ ad: a, idx: performanceIndex(a, totals.get(a.name)!, benchmarks) ?? 0 }))
    .sort((x, y) => y.idx - x.idx);
  const bottom = ranked.filter((r) => r.ad.status === "live").slice(-3).reverse();

  const bands = new Map<Band, number>();
  let early = 0, noData = 0;
  for (const a of live) {
    const c = cards.get(a.name);
    if (!c) continue;
    if (c.state === "too-early") early++;
    else if (c.state === "no-data") noData++;
    else bands.set(c.score.band, (bands.get(c.score.band) ?? 0) + 1);
  }
  const attention = [...fatigue.filter((f) => f.level === "fatigued").map((f) => f.ad.name), ...live.filter((a) => cards.get(a.name)?.state === "scored" && (cards.get(a.name) as { score: { band: Band } }).score.band === "refresh-pause").map((a) => a.name)];

  const platforms = platformKeys();
  const since = shiftDate(asOf, -83);
  const ctrByPlatform = platforms.map((p) => ({
    name: PLATFORM_LABEL[p], color: PLATFORM_COLOR[p],
    points: weeklySeries(inRange(daily.filter((d) => adsByName.get(d.adName)?.platform === p), since, asOf), (t) => rates(t).ctr).slice(0, -1),
  }));

  const winWindow = { from: shiftDate(asOf, -89), to: asOf };
  const groups = buildWinners(ads, daily, winWindow, (a) => formatKind(a));
  const all = groups.flatMap((g) => g.stages.flatMap((st) => st.winners.map((w) => ({ w, platform: g.platform }))));
  const formats = [...new Set(all.map((x) => x.w.format))].sort();
  const lengths = [...new Set(all.map((x) => x.w.length).filter((l): l is string => !!l))].sort((x, y) => parseInt(x) - parseInt(y));
  const spent = groups.reduce((t, g) => t + g.total.spend, 0);
  const best = (rows: typeof all, ok: (x: (typeof all)[number]) => boolean, score: (x: (typeof all)[number]) => number, higher: boolean) => {
    const c = rows.filter(ok);
    return c.length ? c.reduce((m, x) => ((higher ? score(x) > score(m) : score(x) < score(m)) ? x : m)) : undefined;
  };
  const topCtr = best(all, (x) => x.w.totals.impressions >= 10000 && x.w.totals.clicks > 0, (x) => derive(x.w.totals, "ctr") ?? 0, true);
  const lowCpc = best(all, (x) => x.w.totals.clicks >= 50, (x) => derive(x.w.totals, "cpc") ?? Infinity, false);
  const lowCpa = best(all, (x) => x.w.totals.conversions >= 5, (x) => derive(x.w.totals, "cpa") ?? Infinity, false);
  const label = (x?: (typeof all)[number]) => (x ? `${x.w.name}${x.w.length ? ` ${x.w.length}` : ""} on ${platformLabel(x.platform)}` : "");
  // Each leader opens that concept's ads in the gallery, the same way a winner card does.
  const toAds = (x: (typeof all)[number]) => `/gallery?platform=${encodeURIComponent(x.platform)}&q=${encodeURIComponent(x.w.name)}`;
  const takeaways = [
    topCtr && { big: fmtPct(derive(topCtr.w.totals, "ctr")), text: `highest CTR: ${label(topCtr)}.`, href: toAds(topCtr) },
    lowCpc && { big: fmtMoney(derive(lowCpc.w.totals, "cpc")!, 2), text: `lowest cost per click: ${label(lowCpc)}.`, href: toAds(lowCpc) },
    lowCpa && { big: fmtMoney(derive(lowCpa.w.totals, "cpa")!), text: `lowest cost per conversion: ${label(lowCpa)}.`, href: toAds(lowCpa) },
    { big: String(new Set(attention).size), text: `live ${new Set(attention).size === 1 ? "ad needs" : "ads need"} attention (fatigued or below benchmark).`, href: "/performance/fatigue" },
  ].filter(Boolean) as { big: string; text: string; href?: string }[];

  return (
    <>
      <PageHeader title="Dashboard" actions={<UploadPerformance />} />

      <header className="pb-2">
        <p className="text-xs font-semibold uppercase tracking-wide text-muted">Last 90 days through {fmtDate(asOf, { month: "short", day: "numeric", year: "numeric" })} · {groups.length} {groups.length === 1 ? "platform" : "platforms"} · {fmtMoney(spent)} spend</p>
        <h1 className="mt-2 text-3xl font-bold leading-tight text-ink [text-wrap:balance]">Which creatives are driving results</h1>
        <p className="mt-2 max-w-2xl text-muted">Winning concepts by platform and funnel stage. Each concept combines all of its sizes and placements. Lower cost per click and per conversion is better.</p>
      </header>

      <div className="mt-6 grid grid-cols-[repeat(auto-fit,minmax(256px,1fr))] gap-4">
        {takeaways.map((t) => {
          const body = <><b className="block text-3xl font-bold leading-tight tabular-nums text-brand">{t.big}</b><p className="mt-2 text-sm text-ink">{t.text}</p></>;
          return t.href ? <Link key={t.text} href={t.href} className="card block !rounded-tight p-4 hover:border-control">{body}</Link> : <div key={t.text} className="card !rounded-tight p-4">{body}</div>;
        })}
      </div>

      <div id="winners" className="mt-6">
        <Filters formats={formats} lengths={lengths} rootId="winners" />
        <WinnerSections groups={groups} window="the last 90 days" />
      </div>

      <h2 className="mb-4 mt-12 text-xl font-bold text-ink">Trends and alerts</h2>
      <div className="mt-6 grid gap-6 xl:grid-cols-3">
        <Card className="xl:col-span-2" title="CTR by platform" description="Weekly click-through rate, last 12 weeks">
          <LineChart label="Weekly CTR by platform" series={ctrByPlatform} unit="pct" />
        </Card>
        <Card title="Scorecard health" description="Live ads by scorecard band" actions={<Link href="/scorecards" className="text-xs font-medium text-brand-green-600 hover:underline">All scorecards</Link>}>
          <HBar
            label="Live ads by scorecard band"
            items={[
              ...(["keep-scale", "monitor-optimize", "optimize-test", "refresh-pause"] as Band[]).map((b) => ({ label: BAND_LABEL[b], value: bands.get(b) ?? 0, color: { "keep-scale": "#08794A", "monitor-optimize": "#7068EB", "optimize-test": "#D07A2F", "refresh-pause": "#AE453F" }[b] })),
              { label: "Too early", value: early, color: "#AFABA1" },
              { label: "No data", value: noData, color: "#D5D2CB" },
            ]}
          />
        </Card>
      </div>

      <div className="mt-6 grid gap-6 lg:grid-cols-2">
        <Card title="Fatigue alerts" description="Live ads whose 7-day CTR is falling from its peak" actions={<AlertTriangle className="size-4 text-brand-orange-500" aria-hidden />} padded={false}>
          {fatigue.length === 0 ? <p className="p-4 text-sm text-brand-neutral-650">No live ads show signs of fatigue.</p> : (
            <ul className="divide-y divide-brand-neutral-150">
              {fatigue.slice(0, 5).map((f) => (
                <li key={f.ad.id}>
                  <Link href={`/gallery/${f.ad.name}`} className="flex items-center gap-4 px-4 py-4 hover:bg-brand-neutral-100 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-brand-periwinkle-500">
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm font-medium">{f.ad.name}</span>
                      <span className="text-xs text-brand-neutral-650">{f.daysLive} days live · peak {fmtPct(f.peakCtr)} → now {fmtPct(f.currentCtr)}</span>
                    </span>
                    <Sparkline values={f.series.map((s) => s.y)} color={f.level === "fatigued" ? "#AE453F" : "#D07A2F"} label={`CTR trend for ${f.ad.name}`} />
                    <span className={`w-14 text-right text-sm font-semibold tabular-nums ${f.level === "fatigued" ? "text-brand-red-500" : "text-brand-orange-600"}`}>−{f.declinePct.toFixed(0)}%</span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>

      <div className="mt-6 grid gap-6 lg:grid-cols-2">
        <Card title="Refresh or pause candidates" description="Live ads furthest below their benchmark" padded={false}>
          <ul className="divide-y divide-brand-neutral-150">
            {bottom.map(({ ad, idx }) => {
              const c = cards.get(ad.name)!;
              return (
                <li key={ad.id}>
                  <Link href={`/gallery/${ad.name}`} className="flex items-center gap-4 px-4 py-4 hover:bg-brand-neutral-100 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-brand-periwinkle-500">
                    <span className="min-w-0 flex-1"><span className="block truncate text-sm font-medium">{ad.name}</span><PlatformBadge platform={ad.platform} /></span>
                    <span className="text-sm tabular-nums text-brand-red-500">{idx.toFixed(2)}×</span>
                    {c.state === "scored" ? <BandChip band={c.score.band} percent={c.score.percent} /> : <UnscoredChip state={c.state} />}
                  </Link>
                </li>
              );
            })}
          </ul>
        </Card>
      </div>
    </>
  );
}

export default function Dashboard() {
  return (
    <Loadable>
      <Content />
    </Loadable>
  );
}
