import Link from "next/link";
import { connection } from "next/server";
import { getDb } from "@/db";
import { Chip } from "@/components/ui/chip";
import { Card } from "@/components/ui/primitives";
import { Loadable } from "@/components/ui/loadable";
import { VideoFolder } from "@/components/settings/VideoFolder";
import { getVideoLibrary } from "@/lib/db/videos";
import { listImports } from "@/lib/db/import-log";
import { PLATFORM_LABEL } from "@/lib/ui/colors";
import { Reload } from "@/components/gallery/FindPictures";
import { ImportDam } from "@/components/settings/ImportDam";
import { UploadPerformance } from "@/components/scorecards/UploadPerformance";
import { listCampaignIndex, listCampaignPlans, listLandingPages } from "@/lib/db/dam";
import { loadWorkspace } from "@/lib/db/workspace";
import { getDriveConnection, oauthConfigured } from "@/lib/google/oauth";
import { driveConfigured } from "@/lib/import/drive";
import { fmtCompact, fmtDate, fmtInt } from "@/lib/format";

export const metadata = { title: "Data management · Ad Studio" };

function Facts({ items }: { items: { label: string; value: string; note?: string }[] }) {
  return (
    <dl className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
      {items.map((i) => (
        <div key={i.label} className="rounded-tight bg-brand-neutral-100 p-4">
          <dt className="text-xs text-muted">{i.label}</dt>
          <dd className="text-2xl font-semibold tabular-nums text-ink">{i.value}</dd>
          {i.note && <dd className="text-xs text-muted">{i.note}</dd>}
        </div>
      ))}
    </dl>
  );
}

async function Content() {
  await connection();
  const ws = await loadWorkspace();
  const db = ws.db ?? (await getDb());
  const [index, plans, pages, video, person, imports] = await Promise.all([listCampaignIndex(db), listCampaignPlans(db), listLandingPages(db), getVideoLibrary(db), oauthConfigured() ? getDriveConnection() : null, listImports(db)]);
  const ads = ws.ads.filter((a) => !a.isSample);
  const withPicture = ads.filter((a) => a.imageUrl).length;
  const days = new Set(ws.daily.map((p) => p.day));
  const first = [...days].sort()[0];
  const hasData = ws.asOf !== "0000-00-00";
  const adsWithData = new Set(ws.daily.map((p) => p.adName)).size;
  const connected = driveConfigured() || !!person;

  return (
    <div className="space-y-8">
      <Card title="Performance data" description="Platform exports (CSV or xlsx) with one row per ad per day. Ads in the file are matched to Ad Studio ads, or created when there's no match." actions={<UploadPerformance />}>
        <Facts items={[
          { label: "Latest day", value: hasData ? fmtDate(ws.asOf, { month: "short", day: "numeric" }) : "None", note: hasData ? ws.asOf.slice(0, 4) : "Upload an export to begin" },
          { label: "Days covered", value: fmtInt(days.size), note: first ? `Since ${fmtDate(first, { month: "short", day: "numeric", year: "numeric" })}` : undefined },
          { label: "Ads with data", value: fmtInt(adsWithData) },
          { label: "Rows", value: fmtCompact(ws.daily.length) },
        ]} />
        <p className="mt-4 text-xs text-muted">Reads LinkedIn (performance and conversion reports), YouTube/DV360 and Trade Desk exports, as CSV or xlsx. Any breakdown (weekly, monthly and quarterly totals are stored separately from daily). Where a day already has numbers, the report generated most recently wins; an older file never overwrites a newer one, so re-uploading is safe.</p>
        {imports.length > 0 && (
          <div className="mt-6">
            <h3 className="text-sm font-semibold text-ink">Recent uploads</h3>
            <div className="mt-2 overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="text-muted"><tr><th className="py-2 pr-4 font-medium">Uploaded</th><th className="py-2 pr-4 font-medium">File</th><th className="py-2 pr-4 font-medium">Report date</th><th className="py-2 pr-4 text-right font-medium">Days written</th><th className="py-2 pr-4 text-right font-medium">Updated</th><th className="py-2 text-right font-medium">Kept (newer)</th></tr></thead>
                <tbody>
                  {imports.map((i) => (
                    <tr key={i.id} className="border-t border-line">
                      <td className="py-2 pr-4 whitespace-nowrap">{fmtDate(i.uploadedAt.toISOString().slice(0, 10), { month: "short", day: "numeric" })}</td>
                      <td className="max-w-64 truncate py-2 pr-4" title={i.fileName ?? undefined}>{(PLATFORM_LABEL as Record<string, string>)[i.platform] ?? i.platform.toUpperCase()} {i.period !== "daily" ? `${i.period} ` : ""}{i.kind === "conversions" ? "conversions" : "performance"}{i.fileName ? ` · ${i.fileName}` : ""}</td>
                      <td className="py-2 pr-4 whitespace-nowrap">{i.reportDate ?? "unknown"}</td>
                      <td className="py-2 pr-4 text-right tabular-nums">{fmtInt(i.days)}</td>
                      <td className="py-2 pr-4 text-right tabular-nums">{fmtInt(i.updatedDays)}</td>
                      <td className="py-2 text-right tabular-nums">{fmtInt(i.newerKeptDays)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </Card>

      <Card title="Creative library" description="Ads, campaigns and landing pages from the Paid Marketing DAM sheet." actions={<div className="flex items-center gap-2"><Reload /><ImportDam /></div>}>
        <Facts items={[
          { label: "Ads", value: fmtInt(ads.length), note: ws.ads.length > ads.length ? `${fmtInt(ws.ads.length - ads.length)} sample ads hidden from this count` : undefined },
          { label: "With a picture", value: fmtInt(withPicture), note: ads.length ? `${Math.round((withPicture / ads.length) * 100)}% of ads` : undefined },
          { label: "Campaign Index rows", value: fmtInt(index.length) },
          { label: "Calendar rows · landing pages", value: `${fmtInt(plans.length)} · ${fmtInt(pages.length)}` },
        ]} />
        <p className="mt-4 text-xs text-muted">Reload reads the sheet through Google, then looks in Drive for any ad still without a picture. Use the CSV import for the calendar and landing pages, or when Google isn&apos;t connected.</p>
      </Card>

      <Card title="Video library" description="Videos that aren't ads (brand films, customer stories, social cuts) from a Drive folder. They show in the Video Gallery beside your video, CTV and streaming ads.">
        <VideoFolder saved={video?.folderId ? `https://drive.google.com/drive/folders/${video.folderId}` : ""} />
        {video && <p className="mt-4 text-xs text-muted">{fmtInt(video.files.length)} videos in {video.folderName}{video.syncedAt ? `, last read ${fmtDate(video.syncedAt.slice(0, 10), { month: "short", day: "numeric" })}` : ""}. Subfolders are included, three levels deep.</p>}
      </Card>

      <Card title="Google" description="Lets Ad Studio read the DAM sheet and show pictures from Drive." actions={<Link href="/settings/integrations" className="btn btn-sm btn-ghost">Manage</Link>}>
        <div className="flex flex-wrap items-center gap-4">
          <Chip variant={connected ? "completed" : "information"} chevron={false} className="!px-2 !py-2 !text-xs [&_svg]:!size-3">{connected ? "Connected" : "Not connected"}</Chip>
          <span className="text-sm text-brand-neutral-750">{driveConfigured() ? "Using the service account." : person ? `Reading as ${person.email} until a service account is set up.` : "Connect Google under Integrations to load pictures and reload from the sheet."}</span>
        </div>
      </Card>
    </div>
  );
}

export default function DataManagement() {
  return <Loadable><Content /></Loadable>;
}
