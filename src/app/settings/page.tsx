import Link from "next/link";
import { AdminOnly } from "@/components/auth/me";
import { LinkBroken, LinkInterlocked } from "lucide-react";
import { connection } from "next/server";
import { getDb } from "@/db";
import { Chip } from "@/components/ui/chip";
import { PlatformLogo } from "@/components/ads/PlatformLogo";
import { Card } from "@/components/ui/primitives";
import { Loadable } from "@/components/ui/loadable";
import { VideoFolder } from "@/components/settings/VideoFolder";
import { getVideoLibrary } from "@/lib/db/videos";
import { getPeriodMetrics, periodEnd } from "@/lib/db/periods";
import { daysBetween, freshness, lastUploadByPlatform, listImports } from "@/lib/db/import-log";
import { platformLabel } from "@/lib/specs/platforms";
import { PLATFORM_LABEL } from "@/lib/ui/colors";
import { IgnoredAds } from "@/components/settings/IgnoredAds";
import { listIgnored } from "@/lib/db/unmatched";
import { RecentUploads } from "@/components/settings/RecentUploads";
import { Reload } from "@/components/gallery/FindPictures";
import { listDams } from "@/lib/dams/repo";
import { DamSources } from "@/components/settings/DamSources";
import { UploadFolders } from "@/components/settings/UploadFolders";
import { getRoots } from "@/lib/assets/drive-roots";
import { ImportDam } from "@/components/settings/ImportDam";
import { UploadPerformance } from "@/components/scorecards/UploadPerformance";
import { listCampaignIndex, listCampaignPlans, listLandingPages, lpSiteCoverage } from "@/lib/db/dam";
import { UploadAmplitude } from "@/components/landing/UploadAmplitude";
import { AmplitudePrompts } from "@/components/landing/AmplitudePrompts";
import { loadWorkspace } from "@/lib/db/workspace";
import { getDriveConnection, oauthConfigured } from "@/lib/google/oauth";
import { driveConfigured } from "@/lib/import/drive";
import { fmtCompact, fmtDate, fmtInt } from "@/lib/format";

export const metadata = { title: "Data sources · Ad Studio" };

/** Semicircle: how many of the ads have performance data. Green from 80%, amber from 50%, red below. */
function Coverage({ have, total }: { have: number; total: number }) {
  const ratio = total ? Math.min(1, have / total) : 0;
  const tone = ratio >= 0.8 ? "ok" : ratio >= 0.5 ? "warn" : "bad";
  return (
    <div className="rounded-tight bg-brand-neutral-100 p-4">
      <dt className="text-xs text-muted">Ads with data</dt>
      <dd className="relative mx-auto mt-2 w-full max-w-48">
        <svg viewBox="0 0 120 68" className="w-full" role="img" aria-label={`${have} of ${total} ads have performance data`}>
          <path d="M 10 60 A 50 50 0 0 1 110 60" fill="none" stroke="var(--color-line)" strokeWidth="10" strokeLinecap="round" />
          {ratio > 0 && <path d="M 10 60 A 50 50 0 0 1 110 60" fill="none" stroke={`var(--color-${tone}-fg)`} strokeWidth="10" strokeLinecap="round" pathLength="100" strokeDasharray={`${ratio * 100} 100`} />}
        </svg>
        <span className="absolute inset-x-0 bottom-0 text-center text-2xl font-semibold tabular-nums text-ink">{Math.round(ratio * 100)}%</span>
      </dd>
      <dd className="mt-2 text-center text-xs text-muted">{fmtInt(have)} of {fmtInt(total)} ads</dd>
    </div>
  );
}

function Facts({ items, children }: { items: { label: string; value: string; note?: string }[]; children?: React.ReactNode }) {
  return (
    <dl className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
      {items.map((i) => (
        <div key={i.label} className="rounded-tight bg-brand-neutral-100 p-4">
          <dt className="text-xs text-muted">{i.label}</dt>
          <dd className="text-2xl font-semibold tabular-nums text-ink">{i.value}</dd>
          {i.note && <dd className="text-xs text-muted">{i.note}</dd>}
        </div>
      ))}
      {children}
    </dl>
  );
}

async function Content({ flag }: { flag?: string }) {
  await connection();
  const ws = await loadWorkspace();
  const db = ws.db ?? (await getDb());
  const ignored = await listIgnored(db);
  const [index, plans, pages, siteCover, video, person, imports, uploadedAt, periodPoints] = await Promise.all([listCampaignIndex(db), listCampaignPlans(db), listLandingPages(db), lpSiteCoverage(db), getVideoLibrary(db), oauthConfigured() ? getDriveConnection() : null, listImports(db), lastUploadByPlatform(db), getPeriodMetrics(db)]);
  const ads = ws.ads.filter((a) => !a.isSample);
  const withPicture = ads.filter((a) => a.imageUrl).length;
  const days = new Set(ws.daily.map((p) => p.day));
  const first = [...days].sort()[0];
  const hasData = ws.asOf !== "0000-00-00";
  const platformOf = new Map(ws.ads.map((a) => [a.name, a.platform] as const));
  const latestByPlatform = new Map<string, string>();
  for (const p of ws.daily) { const pl = platformOf.get(p.adName); if (pl && p.day > (latestByPlatform.get(pl) ?? "")) latestByPlatform.set(pl, p.day); }
  // Weekly, monthly and quarterly uploads count too: a period's last day is how far its data goes.
  for (const p of periodPoints) { const end = [periodEnd(p.day, p.period), ws.today].sort()[0]; if (end > (latestByPlatform.get(p.platform) ?? "")) latestByPlatform.set(p.platform, end); }
  const platformFreshness = [...latestByPlatform].map(([platform, day]) => ({ platform, day, age: daysBetween(day, ws.today), uploaded: uploadedAt[platform] })).sort((a, b) => b.age - a.age);
  const named = new Set([...ws.daily.map((p) => p.adName), ...periodPoints.map((p) => p.adName)]);
  const adsWithData = ads.filter((a) => named.has(a.name)).length;
  const coverage = new Map<string, { total: number; have: number }>();
  for (const a of ads) { const c = coverage.get(a.platform) ?? coverage.set(a.platform, { total: 0, have: 0 }).get(a.platform)!; c.total += 1; if (named.has(a.name)) c.have += 1; }
  const freshByPlatform = new Map(platformFreshness.map((f) => [f.platform, f] as const));
  const coverageRows = [...coverage].map(([platform, c]) => ({ platform, ...c, fresh: freshByPlatform.get(platform) })).sort((a, b) => b.total - a.total);
  const connected = driveConfigured() || !!person;

  return (
    <div className="space-y-8">
      <Card title="Performance data" description="Platform exports (CSV or xlsx) with one row per ad per day. Ads in the file are matched to Ad Studio ads, or created when there's no match." actions={<UploadPerformance />}>
        <Facts items={[
          { label: "Latest day", value: hasData ? fmtDate(ws.asOf, { month: "short", day: "numeric" }) : "None", note: hasData ? ws.asOf.slice(0, 4) : "Upload an export to begin" },
          { label: "Days covered", value: fmtInt(days.size), note: first ? `Since ${fmtDate(first, { month: "short", day: "numeric", year: "numeric" })}` : undefined },
          { label: "Rows", value: fmtCompact(ws.daily.length) },
        ]}>
          <Coverage have={adsWithData} total={Math.max(ads.length, adsWithData)} />
        </Facts>
        {coverageRows.length > 0 && (
          <div className="mt-6">
            <h3 className="text-sm font-semibold text-ink">Data by platform</h3>
            <p className="mt-0 text-xs text-muted">Which ads have performance data on each platform, and how fresh it is. A platform at 0 has had no upload yet.</p>
            <ul className="mt-2 divide-y divide-line text-sm">
              {coverageRows.map((r) => {
                const f = r.fresh;
                const level = f ? freshness(f.age) : null;
                const pct = r.total ? Math.round((r.have / r.total) * 100) : 0;
                const missing = r.total - r.have;
                return (
                  <li key={r.platform} className="grid items-center gap-x-4 gap-y-2 py-2 sm:grid-cols-[10rem_minmax(0,1fr)_auto]">
                    <span className="flex items-center gap-2 font-medium text-ink"><PlatformLogo platform={r.platform} />{platformLabel(r.platform)}</span>
                    <div className="min-w-0 space-y-2">
                      <div className="flex flex-wrap items-center gap-x-4 gap-y-0">
                        <div role="img" aria-label={`${pct}% of ${platformLabel(r.platform)} ads have data`} className="h-2 w-32 shrink-0 overflow-hidden rounded-round bg-line"><div className="h-full rounded-round bg-brand" style={{ width: `${pct}%` }} /></div>
                        <span className="tabular-nums text-ink">{fmtInt(r.have)} of {fmtInt(r.total)} ads · {pct}%</span>
                        {missing > 0 && <Link href={`/gallery?platform=${encodeURIComponent(r.platform)}&data=none`} className="text-xs underline">See {fmtInt(missing)} without data</Link>}
                      </div>
                      <span className="block text-xs text-muted">{f ? `Data through ${fmtDate(f.day)}${f.uploaded ? ` · last upload ${fmtDate(f.uploaded)}` : ""}` : "No performance data uploaded yet"}</span>
                    </div>
                    <span className="sm:justify-self-end">
                      {f && level ? (level === "fresh" ? <Chip variant="completed">{f.age === 0 ? "Today" : `${f.age}d old`}</Chip> : <Chip variant={level === "stale" ? "failed" : "pending"}>{f.age} days without new data</Chip>) : <Chip variant="pending" chevron={false}>No data</Chip>}
                    </span>
                  </li>
                );
              })}
            </ul>
          </div>
        )}
        <p className="mt-4 text-xs text-muted">Reads LinkedIn (performance and conversion reports), Meta, Reddit, YouTube/DV360 and Trade Desk exports, as CSV or xlsx. Any breakdown (weekly, monthly and quarterly totals are stored separately from daily). Where a day already has numbers, the report generated most recently wins; an older file never overwrites a newer one, so re-uploading is safe.</p>
        {imports.length > 0 && (
          <div className="mt-6">
            <h3 className="text-sm font-semibold text-ink">Recent uploads</h3>
            <div className="mt-2 overflow-x-auto">
              <RecentUploads rows={imports.map((i) => ({
                id: i.id, uploaded: fmtDate(i.uploadedAt.toISOString().slice(0, 10), { month: "short", day: "numeric" }),
                label: `${(PLATFORM_LABEL as Record<string, string>)[i.platform] ?? i.platform.toUpperCase()} ${i.period !== "daily" ? `${i.period} ` : ""}${i.kind === "conversions" ? "conversions" : "performance"}${i.fileName ? ` · ${i.fileName}` : ""}`,
                file: i.fileName ?? "", reportDate: i.reportDate ?? "unknown", days: i.days, updated: i.updatedDays, kept: i.newerKeptDays,
              }))} />
            </div>
          </div>
        )}
      </Card>

      <DamSources dams={await listDams()} />

      <UploadFolders roots={await getRoots()} />

      <Card title="Creative library" description="Ads, campaigns and landing pages from the Paid Marketing DAM sheet." actions={<div className="flex items-center gap-2"><Reload /><ImportDam /></div>}>
        <Facts items={[
          { label: "Ads", value: fmtInt(ads.length), note: ws.ads.length > ads.length ? `${fmtInt(ws.ads.length - ads.length)} sample ads hidden from this count` : undefined },
          { label: "With a picture", value: fmtInt(withPicture), note: ads.length ? `${Math.round((withPicture / ads.length) * 100)}% of ads` : undefined },
          { label: "Campaign Index rows", value: fmtInt(index.length) },
          { label: "Calendar rows · landing pages", value: `${fmtInt(plans.length)} · ${fmtInt(pages.length)}` },
        ]} />
        <p className="mt-4 text-xs text-muted">Reload reads the sheet through Google, then looks in Drive for any ad still without a picture. Use the CSV import for the calendar and landing pages, or when Google isn&apos;t connected.</p>
      </Card>

      <Card title="Landing page analytics" description="Page views, form fills and sign-ups per landing page, from Amplitude chart exports." actions={<UploadAmplitude />}>
        {siteCover.length > 0 ? (
          <ul className="space-y-2 text-sm text-brand-neutral-750">
            {siteCover.map((c) => <li key={c.metric}>{({ views: "Page views", forms: "Form fills", signups: "Sign-ups" } as Record<string, string>)[c.metric] ?? c.metric}: {fmtDate(String(c.from).slice(0, 10), { month: "short", day: "numeric", year: "numeric" })} to {fmtDate(String(c.to).slice(0, 10), { month: "short", day: "numeric", year: "numeric" })}</li>)}
          </ul>
        ) : <p className="text-sm text-muted">Nothing uploaded yet. Landing pages show sample numbers until you do.</p>}
        <AmplitudePrompts />
      </Card>

      <Card title="Video library" description="Videos that aren't ads (brand films, customer stories, social cuts) from a Drive folder. They show in the Video Gallery beside your video, CTV and streaming ads.">
        <VideoFolder saved={video?.folderId ? `https://drive.google.com/drive/folders/${video.folderId}` : ""} />
        {video && <p className="mt-4 text-xs text-muted">{fmtInt(video.files.length)} videos in {video.folderName}{video.syncedAt ? `, last read ${fmtDate(video.syncedAt.slice(0, 10), { month: "short", day: "numeric" })}` : ""}. Subfolders are included, three levels deep.</p>}
      </Card>

      <Card title="Ignored ads" description="Report lines dismissed from Unmatched ads, and ads deleted in Ad Studio. Restore one to bring it back."><IgnoredAds items={ignored} /></Card>

      <Card title="Google Drive" description="Lets Ad Studio read the DAM sheet and show pictures from Drive." actions={<Chip variant={connected ? "completed" : "information"} icon={connected ? LinkInterlocked : LinkBroken} chevron={false}>{connected ? "Connected" : "Not connected"}</Chip>}>
        <p className="text-sm text-brand-neutral-750">{driveConfigured() ? "Using the service account." : person ? `Connected as ${person.email}. Ad Studio reads Drive and the DAM sheet as this account; use Reconnect to switch accounts.` : "Connect your Google account to load pictures and reload from the sheet. Only files you can open appear."}</p>
        {flag && GOOGLE_MSG[flag] && <p className="mt-2 text-sm" role="status">{GOOGLE_MSG[flag]}</p>}
        {!driveConfigured() && <AdminOnly><a href="/api/google/connect" className="btn btn-md btn-secondary mt-4">{person ? "Reconnect Google" : "Connect Google Drive"}</a></AdminOnly>}
      </Card>
    </div>
  );
}

const GOOGLE_MSG: Record<string, string> = { connected: "Google Drive connected.", denied: "Google sign-in was cancelled.", failed: "Couldn't connect. Try again.", partial: "Both Drive and Sheets permissions are needed. Tick them and try again.", "wrong-account": "Use your surveymonkey.com account.", "admin-only": "Only admins can connect Google Drive.", "not-configured": "GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET aren't set." };

async function WithFlag({ searchParams }: { searchParams: Promise<{ google?: string }> }) {
  return <Content flag={(await searchParams).google} />;
}

export default function DataSources({ searchParams }: { searchParams: Promise<{ google?: string }> }) {
  return <Loadable><WithFlag searchParams={searchParams} /></Loadable>;
}
