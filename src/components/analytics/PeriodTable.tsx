import { fmtCompact, fmtDate, fmtMoney, fmtPct } from "@/lib/format";
import type { PeriodKind, PeriodPoint } from "@/lib/db/periods";

const LABEL: Record<PeriodKind, string> = { weekly: "Week of", monthly: "Month", quarterly: "Quarter starting" };
const when = (p: PeriodKind, day: string) => (p === "monthly" ? fmtDate(day, { month: "short", year: "numeric" }) : fmtDate(day, { month: "short", day: "numeric", year: "numeric" }));

/** Totals per period (newest first), summed across whichever ads the rows belong to. */
export function PeriodTable({ period, rows }: { period: PeriodKind; rows: PeriodPoint[] }) {
  const byDay = new Map<string, { spend: number; impressions: number; clicks: number; conversions: number; ads: Set<string> }>();
  for (const r of rows.filter((x) => x.period === period)) {
    const t = byDay.get(r.day) ?? { spend: 0, impressions: 0, clicks: 0, conversions: 0, ads: new Set<string>() };
    t.spend += r.spend; t.impressions += r.impressions; t.clicks += r.clicks; t.conversions += r.conversions; t.ads.add(r.adName);
    byDay.set(r.day, t);
  }
  const list = [...byDay].sort((a, b) => b[0].localeCompare(a[0]));
  if (list.length === 0) return <p className="text-sm text-muted">No {period} data uploaded yet.</p>;
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-left text-sm">
        <thead className="text-xs text-muted"><tr>
          <th className="py-2 pr-4 font-medium">{LABEL[period]}</th><th className="py-2 pr-4 text-right font-medium">Ads</th><th className="py-2 pr-4 text-right font-medium">Spend</th><th className="py-2 pr-4 text-right font-medium">Impressions</th><th className="py-2 pr-4 text-right font-medium">Clicks</th><th className="py-2 pr-4 text-right font-medium">CTR</th><th className="py-2 pr-4 text-right font-medium">Conversions</th><th className="py-2 text-right font-medium">Cost / conv.</th>
        </tr></thead>
        <tbody>
          {list.map(([day, t]) => (
            <tr key={day} className="border-t border-line tabular-nums">
              <td className="py-2 pr-4 whitespace-nowrap">{when(period, day)}</td>
              <td className="py-2 pr-4 text-right">{t.ads.size.toLocaleString("en-US")}</td>
              <td className="py-2 pr-4 text-right">{fmtMoney(t.spend)}</td>
              <td className="py-2 pr-4 text-right">{fmtCompact(t.impressions)}</td>
              <td className="py-2 pr-4 text-right">{t.clicks.toLocaleString("en-US")}</td>
              <td className="py-2 pr-4 text-right">{t.impressions ? fmtPct((t.clicks / t.impressions) * 100) : "—"}</td>
              <td className="py-2 pr-4 text-right">{t.conversions.toLocaleString("en-US")}</td>
              <td className="py-2 text-right">{t.conversions ? fmtMoney(t.spend / t.conversions, 2) : "—"}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
