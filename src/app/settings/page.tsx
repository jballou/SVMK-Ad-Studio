import Link from "next/link";
import { AdminOnly } from "@/components/auth/me";
import { LinkBroken, LinkInterlocked } from "lucide-react";
import { connection } from "next/server";
import { getDb, storageStatus } from "@/db";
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
import { DummyDataSwitch } from "@/components/settings/DummyDataSwitch";
import { UploadFolders } from "@/components/settings/UploadFolders";
import { getRoots } from "@/lib/assets/drive-roots";
import { ImportDam } from "@/components/settings/ImportDam";
import { UploadPerformance } from "@/components/scorecards/UploadPerformance";
import { listCampaignIndex, listCampaignPlans, listLandingPages, lpSiteCoverage } from "@/lib/db/dam";
import { UploadAmplitude } from "@/components/landing/UploadAmplitude";
import { AmplitudePrompts } from "@/components/landing/AmplitudePrompts";
import { loadWorkspace } from "@/lib/db/workspace";
import { getDriveConnection, oauthConfigured } from "@/lib/google/oauth";
import { driveConfigured, driveServiceEmail } from "@/lib/import/drive";
import { indexStats, lastIndexedAt, listDeniedFiles } from "@/lib/ads/ad-text";
import { IndexSearch } from "@/components/settings/IndexSearch";
import { DeniedFiles } from "@/components/settings/DeniedFiles";
import { fmtDate, fmtInt } from "@/lib/format";
import { CountUp } from "@/components/ui/count-up";

export const metadata = { title: "Data sources · Ad Studio" };

/** One of the four stat tiles: Neutral 50 on the card, label on top, the number big, a visual along the bottom. */
function Tile({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex min-h-48 flex-col rounded-tight bg-brand-neutral-50 p-4">
      <dt className="text-xs text-muted">{label}</dt>
      {children}
    </div>
  );
}

/** A thin track with a bar that grows to `pct`. */
function Track({ pct, tone = "bg-brand" }: { pct: number; tone?: string }) {
  return <div role="img" aria-label={`${Math.round(pct)}%`} className="h-2 w-full overflow-hidden rounded-round bg-line"><div className={`grow-x h-full rounded-round ${tone}`} style={{ width: `${Math.max(0, Math.min(100, pct))}%` }} /></div>;
}

/** Semicircle: how many of the ads have performance data. Green from 80%, amber from 50%, red below. */
function Coverage({ have, total }: { have: number; total: number }) {
  const ratio = total ? Math.min(1, have / total) : 0;
  const tone = ratio >= 0.8 ? "ok" : ratio >= 0.5 ? "warn" : "bad";
  return (
    <Tile label="Ads with data">
      <dd className="relative mx-auto mt-auto w-full max-w-48">
        <svg viewBox="0 0 120 68" className="w-full" role="img" aria-label={`${have} of ${total} ads have performance data`}>
          <path d="M 10 60 A 50 50 0 0 1 110 60" fill="none" stroke="var(--color-line)" strokeWidth="10" strokeLinecap="round" />
          {ratio > 0 && <path className="arc-fill" d="M 10 60 A 50 50 0 0 1 110 60" fill="none" stroke={`var(--color-${tone}-fg)`} strokeWidth="10" strokeLinecap="round" pathLength="100" strokeDasharray={`${ratio * 100} 100`} />}
        </svg>
        <span className="absolute inset-x-0 bottom-0 text-center text-2xl font-semibold tabular-nums text-ink"><CountUp to={ratio * 100} format="percent" /></span>
      </dd>
      <dd className="mt-2 text-center text-xs text-muted">{fmtInt(have)} of {fmtInt(total)} ads</dd>
    </Tile>
  );
}

/** The three number tiles that sit beside the coverage arc. Each fills its tile: big number, then a bar or a 30-day strip. */
function PerfTiles({ asOf, ageDays, first, days, rows, perDay, adsWithData, adsTotal }: { asOf: string; ageDays: number; first?: string; days: number; rows: number; perDay: number[]; adsWithData: number; adsTotal: number }) {
  const has = asOf !== "0000-00-00";
  const span = has && first ? Math.max(1, daysBetween(first, asOf) + 1) : 0;
  const fresh = Math.max(0, 100 - (ageDays / 30) * 100);
  const peak = Math.max(1, ...perDay);
  const avg = days ? Math.round(rows / days) : 0;
  return (
    <dl className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
      <Tile label="Latest day">
        {has ? <dd className="mt-2 text-5xl font-semibold leading-none tabular-nums text-ink">{fmtDate(asOf, { month: "short" })} <CountUp to={Number(asOf.slice(8, 10))} /></dd> : <dd className="mt-2 text-3xl font-semibold text-ink">None</dd>}
        <dd className="mt-2 text-xs text-muted">{has ? asOf.slice(0, 4) : "Upload an export to begin"}</dd>
        {has && <dd className="mt-auto space-y-2 pt-4"><Track pct={fresh} tone={ageDays > 14 ? "bg-bad-fg" : ageDays > 7 ? "bg-warn-fg" : "bg-brand"} /><span className="block text-xs text-muted">{ageDays <= 0 ? "Up to date" : `${fmtInt(ageDays)} ${ageDays === 1 ? "day" : "days"} ago`}</span></dd>}
      </Tile>
      <Tile label="Days covered">
        <dd className="mt-2 text-5xl font-semibold leading-none tabular-nums text-ink"><CountUp to={days} /></dd>
        <dd className="mt-2 text-xs text-muted">{first ? `Since ${fmtDate(first, { month: "short", day: "numeric", year: "numeric" })}` : "No days yet"}</dd>
        {span > 0 && <dd className="mt-auto space-y-2 pt-4"><Track pct={(days / span) * 100} /><span className="block text-xs text-muted">{fmtInt(days)} of {fmtInt(span)} days have data</span></dd>}
      </Tile>
      <Tile label="Rows">
        <dd className="mt-2 text-5xl font-semibold leading-none tabular-nums text-ink"><CountUp to={rows} format="compact" /></dd>
        <dd className="mt-2 text-xs text-muted">{avg ? `About ${fmtInt(avg)} a day` : "One row per ad per day"}</dd>
        {perDay.some((n) => n > 0) && (
          <dd className="mt-auto pt-4">
            <div role="img" aria-label="Rows per day over the last 30 days" className="flex h-8 items-end gap-px">
              {perDay.map((n, i) => <span key={i} className="grow-y flex-1 rounded-t-tight bg-brand" style={{ height: `${Math.max(4, (n / peak) * 100)}%`, ["--i" as string]: i }} />)}
            </div>
            <span className="mt-2 block text-xs text-muted">Last 30 days</span>
          </dd>
        )}
      </Tile>
      <Coverage have={adsWithData} total={adsTotal} />
    </dl>
  );
}

function Facts({ items, children }: { items: { label: string; value: string; note?: string }[]; children?: React.ReactNode }) {
  return (
    <dl className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
      {items.map((i) => (
        <div key={i.label} className="rounded-tight bg-brand-neutral-50 p-4">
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
  const perDay = (() => {
    const counts = new Map<string, number>();
    for (const p of ws.daily) counts.set(p.day, (counts.get(p.day) ?? 0) + 1);
    if (!hasData) return Array.from({ length: 30 }, () => 0); // an empty database has no "as of" date yet
    const end = Date.parse(ws.asOf);
    return Array.from({ length: 30 }, (_, i) => counts.get(new Date(end - (29 - i) * 86_400_000).toISOString().slice(0, 10)) ?? 0);
  })();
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
        <PerfTiles asOf={ws.asOf} ageDays={hasData ? daysBetween(ws.asOf, ws.today) : 0} first={first} days={days.size} rows={ws.daily.length} perDay={perDay} adsWithData={adsWithData} adsTotal={Math.max(ads.length, adsWithData)} />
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

      <Card title="Index search" description="Reads the words printed in each ad's picture, and what's said in audio and video ads, so search can find an ad by its copy. Run it after new ads arrive. It can take a while the first time, and it's safe to stop and run again: ads already read are skipped.">
        <IndexSearch {...await indexStats()} lastAt={await lastIndexedAt()} />
        <AdminOnly>
          <div className="mt-8 space-y-2 border-t border-line pt-4">
            <h3 className="text-sm font-semibold text-ink">Files that couldn&apos;t be opened</h3>
            <DeniedFiles files={await listDeniedFiles()} email={driveServiceEmail()} />
          </div>
        </AdminOnly>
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

      <AdminOnly>
        <Card title="Demo data" description="Sample ads and numbers for demos. Off by default. Turning it on shows them to everyone, beside the real ads.">
          <DummyDataSwitch on={ws.dummy} />
        </Card>
      </AdminOnly>

      <Card title="Google Drive" description="Lets Ad Studio read the DAM sheet and show pictures from Drive." actions={<Chip variant={connected ? "completed" : "information"} icon={connected ? LinkInterlocked : LinkBroken} chevron={false}>{connected ? "Connected" : "Not connected"}</Chip>}>
        <p className="text-sm text-brand-neutral-750">{driveConfigured() ? "Using the service account." : person ? `Connected as ${person.email}. Ad Studio reads Drive and the DAM sheet as this account; use Reconnect to switch accounts.` : "Connect your Google account to load pictures and reload from the sheet. Only files you can open appear."}</p>
        {flag && GOOGLE_MSG[flag] && <p className="mt-2 text-sm" role="status">{GOOGLE_MSG[flag]}</p>}
        {!driveConfigured() && <AdminOnly><a href="/api/google/connect" className="btn btn-md btn-secondary mt-4">{person ? "Reconnect Google" : "Connect Google Drive"}</a></AdminOnly>}
      </Card>

      <AdminOnly>
        <Card title="Storage" description="Where Ad Studio's data is kept. If the saved copy can't be read or written, the site keeps running and tells everyone.">
          <StorageInfo />
        </Card>
      </AdminOnly>

      <Card title="Build" description="Which version of Ad Studio is running. After a deploy, refresh and check this matches.">
        <BuildInfo />
      </Card>
    </div>
  );
}

function StorageInfo() {
  const s = storageStatus();
  if (!s) return <p className="text-sm text-brand-neutral-750">Using a database server directly, so there is no saved copy to track.</p>;
  const ok = s.mode === "redis" && !s.saveError;
  return (
    <dl className="grid gap-2 text-sm">
      <div className="flex gap-4"><dt className="w-40 text-muted">Status</dt><dd className="font-semibold">{ok ? "Saving normally" : s.mode === "temporary" ? "Saved data can't be read: showing an empty stand-in" : "Changes aren't being saved"}</dd></div>
      <div className="flex gap-4"><dt className="w-40 text-muted">Last saved</dt><dd>{s.lastSavedAt ? new Date(s.lastSavedAt).toLocaleString("en-US", { dateStyle: "medium", timeStyle: "short" }) : "Not yet since this server started"}</dd></div>
      {s.bytes ? <div className="flex gap-4"><dt className="w-40 text-muted">Saved size</dt><dd>{(s.bytes / 1_048_576).toFixed(1)} MB</dd></div> : null}
      {s.saveError || s.loadError ? <div className="flex gap-4"><dt className="w-40 text-muted">Last error</dt><dd className="break-words">{s.saveError ?? s.loadError}</dd></div> : null}
    </dl>
  );
}

/** The commit this deployment was built from, so you can tell which version is live. Vercel sets these at build time. */
function BuildInfo() {
  const sha = process.env.VERCEL_GIT_COMMIT_SHA;
  const message = process.env.VERCEL_GIT_COMMIT_MESSAGE?.split("\n")[0];
  if (!sha) return <p className="text-sm text-brand-neutral-750">Not built on Vercel from Git, so there is no commit to show.</p>;
  return (
    <dl className="grid gap-x-6 gap-y-2 text-sm sm:grid-cols-[auto_1fr]">
      <dt className="text-muted">Commit</dt>
      <dd className="min-w-0"><a href={`https://github.com/jballou/SVMK-Ad-Studio/commit/${sha}`} target="_blank" rel="noreferrer" className="font-mono underline underline-offset-4">{sha.slice(0, 7)}</a>{message ? <span className="text-brand-neutral-750"> · {message}</span> : null}</dd>
      <dt className="text-muted">Environment</dt>
      <dd className="text-brand-neutral-750">{process.env.VERCEL_ENV ?? "local"}</dd>
    </dl>
  );
}

const GOOGLE_MSG: Record<string, string> = { connected: "Google Drive connected.", denied: "Google sign-in was cancelled.", failed: "Couldn't connect. Try again.", partial: "Both Drive and Sheets permissions are needed. Tick them and try again.", "wrong-account": "Use your surveymonkey.com account.", "admin-only": "Only admins can connect Google Drive.", "not-configured": "GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET aren't set." };

async function WithFlag({ searchParams }: { searchParams: Promise<{ google?: string }> }) {
  return <Content flag={(await searchParams).google} />;
}

export default function DataSources({ searchParams }: { searchParams: Promise<{ google?: string }> }) {
  return <Loadable><WithFlag searchParams={searchParams} /></Loadable>;
}
