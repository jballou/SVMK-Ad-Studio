import { connection } from "next/server";
import { mediaOf, MEDIA } from "@/components/ads/badges";
import { LineChart } from "@/components/charts/LineChart";
import { ReportActions } from "@/components/report/ReportActions";
import { ReportForm } from "@/components/report/ReportForm";
import { DataTable, PageHeader } from "@/components/ui/primitives";
import { Loadable } from "@/components/ui/loadable";
import { dateRangeParams, recentQuarters } from "@/lib/analytics/range";
import { buildReport, type Report, type ReportRow } from "@/lib/analytics/report";
import { getDb } from "@/db";
import { getPeriodMetrics } from "@/lib/db/periods";
import { loadWorkspace } from "@/lib/db/workspace";
import { fmtCompact, fmtDate, fmtInt, fmtMoney, fmtPct } from "@/lib/format";
import { platformLabel } from "@/lib/specs/platforms";

export const metadata = { title: "Generate report · Ad Studio" };

const day = (iso: string) => fmtDate(iso, { month: "short", day: "numeric", year: "numeric" });

function Kpi({ label, value, hint }: { label: string; value: string; hint?: string }) {
  return (
    <div className="rounded-loose border border-line p-4 print:break-inside-avoid">
      <p className="text-xs font-medium text-brand-neutral-650">{label}</p>
      <p className="text-2xl font-semibold tabular-nums text-ink">{value}</p>
      {hint && <p className="text-xs text-muted">{hint}</p>}
    </div>
  );
}

const cols = (first: string, withAds = true) => [{ label: first }, ...(withAds ? [{ label: "Ads", align: "right" as const }] : []), { label: "Spend", align: "right" as const }, { label: "Impr.", align: "right" as const }, { label: "CTR", align: "right" as const }, { label: "Conv.", align: "right" as const }, { label: "Cost / conv.", align: "right" as const }];

function Rows({ rows }: { rows: ReportRow[] }) {
  return rows.map((r) => (
    <tr key={r.label} className="print:break-inside-avoid">
      <td className="py-2 pr-4 font-medium">{r.label}</td>
      <td className="px-4 text-right tabular-nums">{fmtInt(r.ads)}</td>
      <td className="px-4 text-right tabular-nums">{fmtMoney(r.totals.spend)}</td>
      <td className="px-4 text-right tabular-nums">{fmtCompact(r.totals.impressions)}</td>
      <td className="px-4 text-right tabular-nums">{fmtPct(r.rates.ctr)}</td>
      <td className="px-4 text-right tabular-nums">{fmtInt(r.totals.conversions)}</td>
      <td className="py-2 pl-4 text-right tabular-nums">{r.rates.cpa === undefined ? "—" : fmtMoney(r.rates.cpa, 2)}</td>
    </tr>
  ));
}

function summaryText(r: Report, scope: string): string {
  const line = (x: ReportRow) => `- ${x.label}: ${fmtMoney(x.totals.spend)} spend, ${fmtCompact(x.totals.impressions)} impressions, ${fmtPct(x.rates.ctr)} CTR, ${fmtInt(x.totals.conversions)} conversions`;
  return [`Creative performance report: ${day(r.from)} to ${day(r.to)}`, scope, "", ...r.highlights, ...(r.byPlatform.length ? ["", "By platform", ...r.byPlatform.map(line)] : []), ...(r.top.length ? ["", "Top creatives", ...r.top.slice(0, 5).map((t) => `- ${t.title} (${t.platform}): ${fmtInt(t.totals.conversions)} conversions, ${fmtPct(t.rates.ctr)} CTR, ${fmtMoney(t.totals.spend)} spend`)] : [])].join("\n");
}

async function Content({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  await connection();
  const [params, ws] = await Promise.all([searchParams, loadWorkspace()]);
  const range = dateRangeParams(params.from, params.to);
  const platformsPicked = (params.platform ?? "").split(",").filter(Boolean);
  const media = MEDIA.some((m) => m === params.media) ? params.media! : "";
  const funnel = params.funnel ?? "";
  const live = ws.ads.filter((a) => a.status !== "draft");
  const platformOptions = [...new Set(live.map((a) => a.platform))].sort().map((p) => ({ value: p, label: platformLabel(p) }));
  const funnelOptions = [...new Set(live.flatMap((a) => (a.tags.funnel ? [a.tags.funnel] : [])))].sort().map((f) => ({ value: f, label: f }));
  const quarters = recentQuarters(new Date().toISOString().slice(0, 10));

  let body: React.ReactNode = null;
  if (range) {
    const ads = live.filter((a) => (!media || mediaOf(a) === media) && (!platformsPicked.length || platformsPicked.includes(a.platform)) && (!funnel || a.tags.funnel === funnel));
    const period = await getPeriodMetrics(ws.db ?? (await getDb()));
    const r = buildReport({ ads, daily: ws.daily, period, from: range.from, to: range.to, mediaOf, platformLabel });
    const scope = [media || "All creative types", platformsPicked.length ? platformsPicked.map(platformLabel).join(", ") : "All platforms", funnel ? `${funnel} funnel` : "All funnel stages"].join(" · ");
    body = (
      <article id="report" aria-label="Report" className="space-y-6">
        <div className="flex flex-wrap items-end justify-between gap-4 print:hidden"><h2 className="text-lg font-semibold text-ink">Your report</h2><ReportActions summary={summaryText(r, scope)} /></div>
        <div className="card space-y-8 p-8 print:border-0 print:p-0 print:shadow-none">
          <header className="space-y-2 border-b border-line pb-6">
            <p className="text-xs font-medium text-brand-neutral-650">SurveyMonkey Ad Studio</p>
            <h1 className="text-3xl font-bold text-ink">Creative performance report</h1>
            <p className="text-base text-ink">{day(r.from)} to {day(r.to)}</p>
            <p className="text-sm text-muted">{scope}</p>
          </header>
          {r.adsWithData === 0 ? (
            <p className="text-sm text-muted">No ads in this selection have numbers in these dates{r.adsInScope ? ` (${fmtInt(r.adsInScope)} ads match the filters)` : ""}. Try another date range or fewer filters.</p>
          ) : (
            <>
              {r.highlights.length > 0 && <ul className="list-disc space-y-2 pl-6 text-base text-ink">{r.highlights.map((h) => <li key={h}>{h}</li>)}</ul>}
              <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
                <Kpi label="Spend" value={fmtMoney(r.totals.spend)} />
                <Kpi label="Impressions" value={fmtCompact(r.totals.impressions)} />
                <Kpi label="Clicks" value={fmtCompact(r.totals.clicks)} hint={r.rates.cpc === undefined ? undefined : `${fmtMoney(r.rates.cpc, 2)} per click`} />
                <Kpi label="CTR" value={fmtPct(r.rates.ctr)} />
                <Kpi label="Conversions" value={fmtInt(r.totals.conversions)} />
                <Kpi label="Cost per conversion" value={r.rates.cpa === undefined ? "—" : fmtMoney(r.rates.cpa, 2)} />
                <Kpi label="Ads with data" value={fmtInt(r.adsWithData)} hint={`of ${fmtInt(r.adsInScope)} in the selection`} />
                <Kpi label="CPM" value={r.rates.cpm === undefined ? "—" : fmtMoney(r.rates.cpm, 2)} />
              </div>
              {r.weeklyCtr.length > 1 && (
                <section className="space-y-2 print:break-inside-avoid">
                  <h2 className="text-base font-semibold text-ink">Click-through rate by week</h2>
                  <LineChart label="Weekly click-through rate" unit="pct" area series={[{ name: "CTR", color: "var(--color-brand)", points: r.weeklyCtr }]} />
                </section>
              )}
              {r.byPlatform.length > 0 && <section className="space-y-2"><h2 className="text-base font-semibold text-ink">By platform</h2><DataTable caption="Performance by platform" columns={cols("Platform")}><Rows rows={r.byPlatform} /></DataTable></section>}
              {r.byMedia.length > 1 && <section className="space-y-2"><h2 className="text-base font-semibold text-ink">By creative type</h2><DataTable caption="Performance by creative type" columns={cols("Creative type")}><Rows rows={r.byMedia} /></DataTable></section>}
              {r.byFunnel.length > 1 && <section className="space-y-2"><h2 className="text-base font-semibold text-ink">By funnel stage</h2><DataTable caption="Performance by funnel stage" columns={cols("Funnel stage")}><Rows rows={r.byFunnel} /></DataTable></section>}
              <section className="space-y-2">
                <h2 className="text-base font-semibold text-ink">Top creatives</h2>
                <p className="text-sm text-muted">Ranked by conversions, then impressions.</p>
                <DataTable caption="Top creatives" columns={[{ label: "Creative" }, { label: "Platform" }, { label: "Type" }, { label: "Spend", align: "right" }, { label: "Impr.", align: "right" }, { label: "CTR", align: "right" }, { label: "Conv.", align: "right" }]}>
                  {r.top.map((t) => (
                    <tr key={t.name} className="print:break-inside-avoid">
                      <td className="py-2 pr-4 font-medium">{t.title}{t.funnel && <span className="block text-xs font-normal text-muted">{t.funnel}</span>}</td>
                      <td className="px-4">{t.platform}</td>
                      <td className="px-4">{t.media}</td>
                      <td className="px-4 text-right tabular-nums">{fmtMoney(t.totals.spend)}</td>
                      <td className="px-4 text-right tabular-nums">{fmtCompact(t.totals.impressions)}</td>
                      <td className="px-4 text-right tabular-nums">{fmtPct(t.rates.ctr)}</td>
                      <td className="py-2 pl-4 text-right tabular-nums">{fmtInt(t.totals.conversions)}</td>
                    </tr>
                  ))}
                </DataTable>
              </section>
            </>
          )}
          <footer className="border-t border-line pt-4 text-xs text-muted">Source: Ad Studio. Data through {day(ws.asOf)}. Weekly, monthly and quarterly exports count when the period starts inside the dates.</footer>
        </div>
      </article>
    );
  }
  return (
    <div className="space-y-6">
      <div className="print:hidden"><PageHeader title="Generate report" description="Pick a date range, creative type, platforms and funnel stage. The report is built from the matching creatives, ready for a monthly business review or board deck." /></div>
      <ReportForm initial={{ range: range ?? null, media, platforms: platformsPicked, funnel }} quarters={quarters} media={MEDIA.map((m) => ({ value: m, label: m }))} platforms={platformOptions} funnels={funnelOptions} />
      {body}
    </div>
  );
}

export default function ReportPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  return <Loadable><Content searchParams={searchParams} /></Loadable>;
}
