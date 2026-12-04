import Link from "next/link";
import { UploadPerformance } from "@/components/scorecards/UploadPerformance";

/** The one place that explains why a page is empty: what's missing, and what to do about it. */
export function noDataReason(ws: { ads: unknown[]; daily: unknown[]; dummy: boolean; periodic?: number }): { title: string; body: string; href?: string } | null {
  if (ws.daily.length > 0) return null;
  if (ws.periodic) return { title: "Daily data not available", body: "Only weekly, monthly or quarterly reports have been uploaded, so this daily view can't be drawn. Upload a daily report for best results, or see the totals by period.", href: "/performance/periods" };
  const off = ws.dummy ? "" : "Dummy data is off, so only real data is shown. ";
  if (ws.ads.length === 0) return { title: "No ads yet", body: `${off}Ad Studio has no ads. Upload a LinkedIn performance export to add your ads and their numbers, or build a batch from a template.` };
  return { title: "No performance numbers yet", body: `${off}There ${ws.ads.length === 1 ? "is 1 ad" : `are ${ws.ads.length.toLocaleString("en-US")} ads`} but no daily performance data for ${ws.ads.length === 1 ? "it" : "them"}. Upload a performance export to fill this in.` };
}

export function NoData({ reason }: { reason: { title: string; body: string; href?: string } }) {
  return (
    <div className="flex flex-col items-center gap-4 rounded-loose border border-dashed border-brand-neutral-250 p-8 text-center" role="status">
      <h2 className="text-lg font-semibold">{reason.title}</h2>
      <p className="max-w-xl text-sm text-muted">{reason.body}</p>
      <div className="flex gap-2"><UploadPerformance variant="primary" />{reason.href && <Link href={reason.href} className="btn btn-md btn-secondary">View by period</Link>}</div>
    </div>
  );
}
