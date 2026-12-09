import { mediaOf, MEDIA } from "@/components/ads/badges";
import { dateRangeParams } from "@/lib/analytics/range";
import { buildReport, type Report } from "@/lib/analytics/report";
import { getDb } from "@/db";
import { getPeriodMetrics } from "@/lib/db/periods";
import type { Workspace } from "@/lib/db/workspace";
import { platformLabel } from "@/lib/specs/platforms";

export interface ReportSelection { from?: string; to?: string; media?: string; /** Comma-separated platform keys. */ platform?: string; funnel?: string }

/** The report for a selection (date range, creative type, platforms, funnel stage), or null when there is no valid date range. */
export async function reportFor(ws: Workspace, sel: ReportSelection): Promise<{ report: Report; scope: string } | null> {
  const range = dateRangeParams(sel.from, sel.to);
  if (!range) return null;
  const platforms = (sel.platform ?? "").split(",").filter(Boolean);
  const media = MEDIA.some((m) => m === sel.media) ? sel.media! : "";
  const funnel = sel.funnel ?? "";
  const ads = ws.ads.filter((a) => a.status !== "draft" && (!media || mediaOf(a) === media) && (!platforms.length || platforms.includes(a.platform)) && (!funnel || a.tags.funnel === funnel));
  const period = await getPeriodMetrics(ws.db ?? (await getDb()));
  const report = buildReport({ ads, daily: ws.daily, period, from: range.from, to: range.to, mediaOf, platformLabel });
  const scope = [media || "All creative types", platforms.length ? platforms.map(platformLabel).join(", ") : "All platforms", funnel ? `${funnel} funnel` : "All funnel stages"].join(" · ");
  return { report, scope };
}
