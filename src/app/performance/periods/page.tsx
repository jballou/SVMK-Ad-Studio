import Link from "next/link";
import { connection } from "next/server";
import { PeriodTable } from "@/components/analytics/PeriodTable";
import { LineChart } from "@/components/charts/LineChart";
import { Loadable } from "@/components/ui/loadable";
import { Card, EmptyState, Stat } from "@/components/ui/primitives";
import { UploadPerformance } from "@/components/scorecards/UploadPerformance";
import { getPeriodMetrics, PERIODS, type PeriodKind } from "@/lib/db/periods";
import { loadWorkspace } from "@/lib/db/workspace";
import { fmtCompact, fmtMoney, fmtPct } from "@/lib/format";
import { PLATFORM_LABEL } from "@/lib/ui/colors";

export const metadata = { title: "By period · Ad Studio" };

type Search = { period?: string; platform?: string };

async function Content({ searchParams }: { searchParams: Promise<Search> }) {
  await connection();
  const [q, ws] = await Promise.all([searchParams, loadWorkspace()]);
  const all = await getPeriodMetrics(ws.db);
  const names = new Set(ws.ads.map((a) => a.name));
  const real = all.filter((r) => names.has(r.adName));
  const counts = Object.fromEntries(PERIODS.map((p) => [p, real.filter((r) => r.period === p).length])) as Record<PeriodKind, number>;
  const period = (PERIODS as string[]).includes(q.period ?? "") ? (q.period as PeriodKind) : PERIODS.find((p) => counts[p] > 0) ?? "monthly";
  const platform = q.platform && q.platform in PLATFORM_LABEL ? q.platform : undefined;
  const rows = real.filter((r) => !platform || r.platform === platform);
  const mine = rows.filter((r) => r.period === period);
  const platforms = [...new Set(real.map((r) => r.platform))];
  const daily = ws.daily.length > 0;

  if (real.length === 0) {
    return (
      <EmptyState title="No weekly, monthly or quarterly data yet" body="Reports uploaded with a weekly, monthly or quarterly breakdown appear here. Daily reports feed the other Performance views." action={<UploadPerformance variant="primary" />} />
    );
  }

  const sum = (f: (r: (typeof mine)[number]) => number) => mine.reduce((a, r) => a + f(r), 0);
  const spend = sum((r) => r.spend), imp = sum((r) => r.impressions), clk = sum((r) => r.clicks), conv = sum((r) => r.conversions);
  const series = (f: (r: (typeof mine)[number]) => number) => {
    const m = new Map<string, number>();
    for (const r of mine) m.set(r.day, (m.get(r.day) ?? 0) + f(r));
    return [...m].sort((a, b) => a[0].localeCompare(b[0])).map(([x, y]) => ({ x, y }));
  };
  const href = (p: PeriodKind) => `/performance/periods?period=${p}${platform ? `&platform=${platform}` : ""}`;

  return (
    <div className="space-y-6">
      {!daily && <p role="status" className="rounded-tight bg-brand-neutral-100 p-4 text-sm text-brand-neutral-750"><span className="font-medium text-ink">Daily data not available.</span> Everything uploaded so far is weekly, monthly or quarterly, so day-level charts, fatigue and scoring stay empty. Upload a daily report for best results.</p>}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <ul suppressHydrationWarning className="seg seg-md" aria-label="Breakdown">
          {PERIODS.map((p) => <li key={p} className="flex"><Link href={href(p)} aria-current={p === period ? "page" : undefined} className="seg-item">{p[0].toUpperCase() + p.slice(1)} ({counts[p].toLocaleString("en-US")})</Link></li>)}
        </ul>
        <form method="get" action="/performance/periods" className="flex items-end gap-2" aria-label="Filters">
          <input type="hidden" name="period" value={period} />
          <label className="text-xs font-medium text-muted">Platform
            <select name="platform" defaultValue={platform ?? ""} className="mt-0 block h-10 rounded-tight border border-control bg-card px-4 text-sm text-ink">
              <option value="">All platforms</option>
              {platforms.map((p) => <option key={p} value={p}>{PLATFORM_LABEL[p] ?? p}</option>)}
            </select>
          </label>
          <button type="submit" className="btn btn-md btn-secondary">Apply</button>
        </form>
      </div>
      {mine.length === 0 ? <p className="text-sm text-muted">No {period} data{platform ? ` for ${PLATFORM_LABEL[platform]}` : ""} uploaded yet.</p> : (
        <>
          <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-5">
            <Stat label="Spend" value={fmtMoney(spend)} />
            <Stat label="Impressions" value={fmtCompact(imp)} />
            <Stat label="CTR" value={imp ? fmtPct((clk / imp) * 100) : "—"} />
            <Stat label="Conversions" value={conv.toLocaleString("en-US")} />
            <Stat label="Cost / conv." value={conv ? fmtMoney(spend / conv, 2) : "—"} />
          </div>
          <div className="grid gap-6 lg:grid-cols-2">
            <Card title="Spend"><LineChart label={`${period} spend`} unit="usd" series={[{ name: "Spend", color: "#5568BF", points: series((r) => r.spend) }]} height={180} area /></Card>
            <Card title="Impressions"><LineChart label={`${period} impressions`} unit="compact" series={[{ name: "Impressions", color: "#908D89", points: series((r) => r.impressions) }]} height={180} area /></Card>
          </div>
        </>
      )}
      <Card title={`${period[0].toUpperCase() + period.slice(1)} totals`} description="Summed across ads. These come from reports uploaded with this breakdown and are separate from the daily numbers.">
        <PeriodTable period={period} rows={rows} />
      </Card>
    </div>
  );
}

export default function Periods({ searchParams }: { searchParams: Promise<Search> }) {
  return <Loadable><Content searchParams={searchParams} /></Loadable>;
}
