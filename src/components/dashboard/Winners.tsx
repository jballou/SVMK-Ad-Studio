import Link from "next/link";
import { ConceptMedia } from "./ConceptMedia";
import { PlatformLogo } from "@/components/ads/PlatformLogo";
import { derive } from "@/lib/metrics/csv";
import type { PlatformGroup, Winner } from "@/lib/analytics/winners";
import { fmtCompact, fmtMoney, fmtPct } from "@/lib/format";
import { platformLabel } from "@/lib/specs/platforms";

function Card({ w, platform, maxCpa }: { w: Winner; platform: string; maxCpa: number }) {
  const t = w.totals;
  const cpa = derive(t, "cpa");
  const cpc = derive(t, "cpc");
  const pct = cpa && maxCpa ? Math.max(4, Math.round((cpa / maxCpa) * 100)) : 0;
  return (
    <Link href={`/gallery?platform=${encodeURIComponent(platform)}&q=${encodeURIComponent(w.name)}`} data-card data-fmt={w.format} data-len={w.length ?? ""} className="card flex min-w-0 flex-col gap-2 !rounded-tight p-4 hover:border-control">
      <ConceptMedia ad={{ name: w.lead.name, platform: w.lead.platform, adType: w.lead.adType, placement: w.lead.placement, width: w.lead.width, height: w.lead.height, art: w.lead.art, copy: w.lead.copy, imageUrl: w.lead.imageUrl, fileUrl: w.lead.fileUrl, driveFileId: w.lead.driveFileId }} />
      <div className="flex items-start justify-between gap-2">
        <span className="min-w-0 text-sm font-semibold leading-6 text-ink [overflow-wrap:anywhere]">{w.name}{w.month && <span className="font-normal text-muted"> ({w.month})</span>}</span>
        <span className="shrink-0 rounded-round bg-n-100 px-2 text-xs font-medium text-n-800">{w.format}{w.length ? ` · ${w.length}` : ""}</span>
      </div>
      <p className="text-xs text-muted tabular-nums">{fmtMoney(t.spend)} spend · {w.sizes > 1 ? `${w.sizes} dimensions combined` : "1 dimension"} · {fmtCompact(t.impressions)} impressions</p>
      {w.badges.length > 0 && <div className="flex flex-wrap gap-2">{w.badges.map((b) => <span key={b} className={`rounded-tight px-2 text-xs font-medium ${b === "Volume leader" ? "bg-n-150 text-ink" : "bg-brand-green-100 text-brand-green-600"}`}>{b}</span>)}</div>}
      <dl className="grid grid-cols-2 gap-4 tabular-nums">
        <div><dt className="text-xs uppercase tracking-wide text-muted">CTR</dt><dd className="text-xl font-semibold text-ink">{fmtPct(derive(t, "ctr"))}</dd><dd className="text-xs text-muted">{cpc !== undefined ? `${fmtMoney(cpc, 2)} per click` : "no clicks"}</dd></div>
        <div><dt className="text-xs uppercase tracking-wide text-muted">Conversions</dt><dd className={`text-xl font-semibold ${t.conversions ? "text-ink" : "text-muted"}`}>{t.conversions.toLocaleString("en-US")}</dd><dd className="text-xs text-muted">{cpa !== undefined ? `${fmtMoney(cpa)} each` : "none recorded"}</dd></div>
      </dl>
      {pct > 0 && (
        <div>
          <p className="flex justify-between text-xs text-muted"><span>Cost per conversion</span><span>{fmtMoney(cpa!)}</span></p>
          <div role="img" aria-label={`Cost per conversion ${fmtMoney(cpa!)}`} className="mt-2 h-2 overflow-hidden rounded-round bg-line"><div className={`h-full ${w.badges.includes("Cheapest conversion") ? "bg-brand" : "bg-n-400"}`} style={{ width: `${pct}%` }} /></div>
        </div>
      )}
    </Link>
  );
}

/** One section per platform, one group per funnel stage, a card per concept (all of its sizes together). */
export function WinnerSections({ groups, window }: { groups: PlatformGroup[]; window: string }) {
  if (groups.length === 0) return <p className="text-sm text-muted">No ads had impressions in {window}.</p>;
  return (
    <div className="space-y-8">
      {groups.map((g) => {
        const t = g.total;
        return (
          <section key={g.platform} data-platform aria-labelledby={`plat-${g.platform}`}>
            <div className="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-2 border-b-2 border-ink pb-2">
              <h2 id={`plat-${g.platform}`} className="flex items-center gap-2 text-xl font-bold text-ink"><PlatformLogo platform={g.platform} />{platformLabel(g.platform)}</h2>
              <p className="flex flex-wrap gap-x-6 gap-y-0 text-sm text-muted tabular-nums">
                <span><strong className="font-semibold text-ink">{fmtMoney(t.spend)}</strong> spend</span>
                <span><strong className="font-semibold text-ink">{fmtCompact(t.impressions)}</strong> impressions</span>
                <span><strong className="font-semibold text-ink">{fmtPct(derive(t, "ctr"))}</strong> CTR</span>
                <span><strong className="font-semibold text-ink">{t.conversions.toLocaleString("en-US")}</strong> conversions{derive(t, "cpa") !== undefined && ` (${fmtMoney(derive(t, "cpa")!)} each)`}</span>
              </p>
            </div>
            {g.stages.map((s) => {
              const maxCpa = Math.max(0, ...s.winners.map((w) => derive(w.totals, "cpa") ?? 0));
              return (
                <div key={s.stage} data-stage className="mt-6">
                  <div className="flex flex-wrap items-baseline justify-between gap-x-4">
                    <h3 className="text-base font-bold text-ink">{s.label}</h3>
                    <span className="text-xs text-muted">{s.concepts > s.winners.length ? `Top ${s.winners.length} of ${s.concepts} concepts by spend` : `${s.concepts} ${s.concepts === 1 ? "concept" : "concepts"}`}</span>
                  </div>
                  <p className="mb-4 text-sm text-muted tabular-nums"><strong className="font-semibold text-ink">{fmtMoney(s.total.spend)}</strong> spend · <strong className="font-semibold text-ink">{fmtCompact(s.total.impressions)}</strong> impressions · <strong className="font-semibold text-ink">{fmtPct(derive(s.total, "ctr"))}</strong> CTR · <strong className="font-semibold text-ink">{s.total.conversions.toLocaleString("en-US")}</strong> conversions</p>
                  <div className="grid grid-cols-[repeat(auto-fill,minmax(256px,1fr))] gap-4">{s.winners.map((w) => <Card key={w.key} w={w} platform={g.platform} maxCpa={maxCpa} />)}</div>
                </div>
              );
            })}
          </section>
        );
      })}
    </div>
  );
}
