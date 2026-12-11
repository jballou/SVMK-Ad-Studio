import Link from "next/link";
import { PlatformRegistry } from "@/components/ui/platform-registry";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { Calendar, ChevronLeft, CircleCheck, CircleX, ImageOff, TrendingDown } from "lucide-react";
import { AdArt } from "@/components/ads/AdArt";
import { BandChip, NoDataChip, PlatformBadge, StatusChip, TooEarlyChip } from "@/components/ads/badges";
import { LineChart } from "@/components/charts/LineChart";
import { CanEdit } from "@/components/auth/me";
import { EditGate } from "@/components/auth/edit-gate";
import { listContentTags } from "@/lib/content-tags/repo";
import { keywordList } from "@/lib/content-tags/parse";
import { StatusControl, TagEditor } from "@/components/gallery/AdControls";
import { PreviewSwitcher } from "@/components/gallery/PreviewSwitcher";
import { Card, Stat } from "@/components/ui/primitives";
import { DriveIcon } from "@/components/ads/DriveIcon";
import { AdVisual } from "@/components/gallery/AdVisual";
import { formatKind } from "@/components/ads/badges";
import { driveIdOf, playSource, slideList } from "@/lib/ads/media";
import { PeriodTable } from "@/components/analytics/PeriodTable";
import { getPeriodMetrics, PERIODS } from "@/lib/db/periods";
import { dailySeries, rates, sumPoints, totalsByAd } from "@/lib/analytics/aggregate";
import { assessFatigue } from "@/lib/analytics/fatigue";
import { scoreAll } from "@/lib/analytics/scorecards";
import { periodFor } from "@/lib/db/repo";
import { loadWorkspace } from "@/lib/db/workspace";
import { fmtCompact, fmtDate, fmtLaunch, fmtMoney, fmtPct } from "@/lib/format";
import { MAX_POINTS, type Criterion } from "@/lib/scorecard/score";
import { allPlacements, customPlatforms, specOverrides, platformLabel } from "@/lib/specs/platforms";
import { PLATFORM_COLOR, PLATFORM_LABEL } from "@/lib/ui/colors";
import { Loadable } from "@/components/ui/loadable";
import { getDb } from "@/db";
import { eq } from "drizzle-orm";
import { ads } from "@/db/schema";
import { loadChecks } from "@/lib/scorecard/load";
import { MapToDam } from "@/components/gallery/MapToDam";
import { LinkData } from "@/components/gallery/LinkData";
import { DeleteAd } from "@/components/gallery/DeleteAd";
import { adPath, carriedQuery, crumbs, type Origin } from "@/lib/ads/origin";
import { listAdCopy, listCampaignNames } from "@/lib/db/dam";
import { copyPlatformKey, stripSize } from "@/lib/import/copy";
import type { AdRecord } from "@/lib/ads/types";

const CRITERIA: [Criterion, string][] = [
  ["campaignActive", "Part of an active campaign"], ["landingPageClear", "Landing page messaging is clear"], ["ctaMatch", "CTA matches landing page"], ["icpMatch", "Messaging is ICP-specific and targeting matches"],
  ["underNinetyDays", "In market under 90 days"], ["primaryMetrics", "Primary metrics beat benchmarks"], ["secondaryMetrics", "Secondary metrics beat benchmarks"], ["topPerformer", "Top performer in its group"],
];

type CopyLine = Awaited<ReturnType<typeof listAdCopy>>[number];

function CopyList({ rows, showPlatform }: { rows: CopyLine[]; showPlatform?: boolean }) {
  const cta = rows.find((r) => r.cta)?.cta, url = rows.find((r) => r.url)?.url, geo = rows.find((r) => r.geo)?.geo;
  return (
    <dl className="space-y-4 text-sm">
      {rows.map((r) => (
        <div key={r.id}>
          <dt className="text-xs font-medium text-brand-neutral-650">{[showPlatform ? r.platform : "", r.copyType || "Copy", r.carousel ? `card ${r.carousel}` : ""].filter(Boolean).join(" · ")}</dt>
          <dd className="mt-0 whitespace-pre-line">{r.text}{r.charLimit ? <span className={`ml-2 text-xs tabular-nums ${r.text.length > r.charLimit ? "text-brand-red-500" : "text-brand-neutral-550"}`}>{r.text.length}/{r.charLimit}</span> : null}</dd>
        </div>
      ))}
      {cta && <div><dt className="text-xs font-medium text-brand-neutral-650">CTA</dt><dd className="mt-0">{cta}</dd></div>}
      {url && <div><dt className="text-xs font-medium text-brand-neutral-650">Landing page{geo ? ` · ${geo}` : ""}</dt><dd className="mt-0 break-all"><a href={url} target="_blank" rel="noreferrer" className="underline">{url}</a></dd></div>}
    </dl>
  );
}

/** An ad whose linked file hasn't been typed yet gets it from Drive now, so its play button doesn't wait for a Reload. */
async function withFileType(ad: AdRecord, db: Awaited<ReturnType<typeof getDb>>): Promise<AdRecord> {
  const id = driveIdOf(ad.driveFileId) ?? driveIdOf(ad.fileUrl);
  if (ad.fileMime !== undefined || !id) return ad;
  try {
    const { fileMimeTypes } = await import("@/lib/import/drive");
    const mime = (await fileMimeTypes([id])).get(id);
    if (mime === undefined) return ad;
    await db.update(ads).set({ fileMime: mime }).where(eq(ads.name, ad.name));
    return { ...ad, fileMime: mime || undefined };
  } catch {
    return ad;
  }
}

async function Content({ name: raw, origin, qs }: { name: string; origin: Origin; qs: string }) {
  await connection();
  const name = decodeURIComponent(raw);
  const ws = await loadWorkspace();
  const found = ws.adsByName.get(name);
  if (!found) notFound();
  const ad = await withFileType(found, ws.db ?? (await getDb()));

  const points = ws.pointsByAd.get(name) ?? [];
  const allPeriod = await getPeriodMetrics(ws.db);
  const periodRows = allPeriod.filter((p) => p.adName === name);
  // No numbers for this ad while others on its platform have some: its data is probably filed under another name.
  const dataMissing = points.length === 0 && periodRows.length === 0 && ad.status !== "draft" && (ws.daily.some((d) => ws.adsByName.get(d.adName)?.platform === ad.platform) || allPeriod.some((p) => p.platform === ad.platform));
  const t = sumPoints(points);
  const r = rates(t);
  const fatigue = assessFatigue(ad, points, ws.asOf);
  const { assess, merged: checks } = await loadChecks(ws.db, ws.ads, periodFor(ws.today));
  const card = scoreAll(ws.ads, totalsByAd(ws.daily), ws.benchmarks, checks, ws.today, ws.gate).get(name);
  const notes = assess[name] ?? {};
  const siblings = ws.ads.filter((a) => a.conceptKey === ad.conceptKey && a.name !== name);
  const placement = allPlacements().find((p) => p.key === ad.placement);
  const tag = ad.content ? (await listContentTags()).find((c) => c.id === ad.content!.id) : undefined;
  const sheetCopy = await listAdCopy(ws.db ?? (await getDb()), stripSize(name));
  const fromReport = !!ad.tags.source?.endsWith("-import");
  const campaignNames = fromReport ? await listCampaignNames(ws.db ?? (await getDb())) : [];
  const own = sheetCopy.filter((c) => copyPlatformKey(c.platform) === ad.platform);
  const others = sheetCopy.filter((c) => copyPlatformKey(c.platform) !== ad.platform);
  // Platform text for the preview comes from the sheet when it has this ad; the concept's own copy fills the rest.
  const pick = (re: RegExp) => own.find((c) => re.test(c.copyType) && !/carousel|offer/i.test(c.copyType));
  const sheetHeadline = pick(/headline|subject/i), sheetIntro = pick(/primary|intro|caption|body|description/i);
  const copy: AdRecord["copy"] = own.length
    ? { headline: ad.copy?.headline ?? "", intro: sheetIntro?.text ?? ad.copy?.intro ?? "", platformHeadline: sheetHeadline?.text ?? ad.copy?.platformHeadline ?? "", cta: own.find((c) => c.cta)?.cta ?? ad.copy?.cta ?? "", landing: own.find((c) => c.url)?.url ?? ad.copy?.landing ?? "" }
    : ad.copy;
  // The picture is the ad's own Drive file when the creative has no picture of its own (a manual match, say).
  const linkedId = driveIdOf(ad.driveFileId) ?? driveIdOf(ad.fileUrl);
  const previewAd = { ...ad, copy, imageUrl: ad.imageUrl ?? (linkedId && !/^(audio|video)\//.test(ad.fileMime ?? "") ? `/api/drive/${linkedId}` : undefined) };
  const limit = placement?.copyLimits ?? [];
  const lim = (f: string) => limit.find((l) => l.field === f)?.max;

  const kind = formatKind(ad);
  const playable = playSource(ad, kind);
  const slideLabels = kind === "Carousel" ? slideList(ad).map((s) => s.label) : [];
  const slideCount = slideLabels.length;
  const ctr = dailySeries(points, (x) => rates(x).ctr);
  const impressions = dailySeries(points, (x) => x.impressions);
  const rolling = fatigue?.series ?? [];

  return (
    <>
      <PlatformRegistry platforms={customPlatforms()} overrides={specOverrides()} />
      <nav aria-label="Breadcrumb" className="mb-4 flex flex-wrap items-center gap-2 text-sm text-brand-neutral-650">
        <ChevronLeft className="size-4" aria-hidden />
        {crumbs(origin, qs).map((c, i) => <span key={c.href} className="flex items-center gap-2">{i > 0 && <span aria-hidden>/</span>}<Link href={c.href} className="hover:text-brand-neutral-900 hover:underline">{c.label}</Link></span>)}
      </nav>
      <header className="mb-6 flex flex-wrap items-start justify-between gap-4">
        <div className="min-w-0">
          <h1 className="break-all text-2xl font-semibold tracking-tight">{ad.name}</h1>
          <div className="mt-2 flex flex-wrap items-center gap-4">
            <StatusChip status={ad.status} /><PlatformBadge platform={ad.platform} />
            {ad.launchedAt && <span className="inline-flex items-center gap-2 text-sm text-brand-neutral-650"><Calendar aria-hidden className="size-4" /><span className="sr-only">Launched </span><time dateTime={ad.launchedAt}>{fmtLaunch(ad.launchedAt, ad.launchMonthOnly)}</time></span>}
            <span className="text-sm text-brand-neutral-650">{kind === "Carousel" ? `${platformLabel(ad.platform)} carousel${slideLabels.length > 1 ? ` · ${slideLabels.length} slides (${slideLabels[0]}–${slideLabels[slideLabels.length - 1]})` : ""}` : placement?.label ?? ad.placement} · {ad.width}×{ad.height}</span>
            <span className="text-sm text-brand-neutral-650">{ad.campaign}</span>
            {ad.fileUrl && <a href={ad.fileUrl} target="_blank" rel="noreferrer" className="inline-flex items-center gap-2 text-sm underline">{/drive\.google\.com/.test(ad.fileUrl) && <DriveIcon className="size-3.5" />}Open file</a>}
            {ad.srtUrl && <a href={ad.srtUrl} target="_blank" rel="noreferrer" className="text-sm underline">Captions (SRT)</a>}
          </div>
          {tag && (
            <div className="mt-4 max-w-3xl space-y-2">
              <div className="flex flex-wrap items-center gap-2 text-sm">
                <Link href={`/gallery?${new URLSearchParams({ topic: tag.topic })}`} className="inline-flex items-center gap-2 rounded-round bg-brand-green-100 px-4 py-2 leading-none font-medium text-brand-green-600 hover:bg-brand-green-200">{tag.topic}</Link>
                {tag.type && <Link href={`/gallery?${new URLSearchParams({ type: tag.type })}`} className="rounded-round bg-brand-periwinkle-100 px-4 py-2 leading-none text-brand-periwinkle-800 hover:bg-brand-periwinkle-200">{tag.type}</Link>}
                {keywordList(tag).map((k) => <Link key={k} href={`/gallery?${new URLSearchParams({ q: k })}`} className="rounded-round bg-brand-neutral-100 px-4 py-2 leading-none text-brand-neutral-850 hover:bg-brand-neutral-150">{k}</Link>)}
                <span className="text-xs text-brand-neutral-650">Content tag {tag.id}</span>
              </div>
              {tag.description && <p className="text-sm text-brand-neutral-750">{tag.description}</p>}
            </div>
          )}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <CanEdit><StatusControl name={ad.name} status={ad.status} /></CanEdit>
          {ad.tags.source === "dam-sheet" && <CanEdit><MapToDam adName={ad.name} review={false} linkOnly /></CanEdit>}
          {fromReport && !ad.tags.damMissing && <CanEdit><MapToDam adName={ad.name} review={false} campaigns={campaignNames} campaign={ad.campaign ?? ""} /></CanEdit>}
          <CanEdit><DeleteAd name={ad.name} /></CanEdit>
        </div>
      </header>

      {dataMissing && (
        <div role="note" className="mb-6 flex items-start gap-2 rounded-tight border border-brand-orange-600 bg-card p-4 text-sm">
          <TrendingDown aria-hidden className="mt-0 size-4 shrink-0 text-brand-orange-600" />
          <p className="min-w-0 flex-1"><strong className="font-semibold">Data missing.</strong> Other {platformLabel(ad.platform)} ads have performance numbers, but none are linked to this one. Its numbers may be filed under a different name in the report: use Link data to pick the report ad that is this ad.</p>
          <CanEdit><LinkData adName={ad.name} /></CanEdit>
        </div>
      )}

      {ad.tags.damMissing && (
        <div role="note" className="mb-6 flex items-start gap-2 rounded-tight border border-brand-orange-600 bg-card p-4 text-sm">
          <ImageOff aria-hidden className="mt-0 size-4 shrink-0 text-brand-orange-600" />
          <p className="min-w-0 flex-1"><strong className="font-semibold">DAM entry missing.</strong> This ad comes from an uploaded performance report, and no single ad in the DAM sheet matches its name ({ad.name}) by concept, month and dimensions or duration. {ad.tags.damReview ? "Some DAM ads look close; use Sync ad to choose the right one or paste its Drive link." : "Add it to the Ad Repository and click Reload, or use Sync ad to pick its DAM ad or paste its Drive link."}</p>
          <CanEdit><MapToDam adName={ad.name} review={!!ad.tags.damReview} campaigns={campaignNames} campaign={ad.campaign ?? ""} /></CanEdit>
        </div>
      )}
      <div className="grid gap-6 xl:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
        <div className="min-w-0 space-y-6">
          {(playable || slideCount > 1) && (
            <Card title={playable ? (kind === "Audio" || playable.kind === "audio" ? "Audio" : "Video") : "Carousel"} description={playable ? `Play the finished ${kind === "Audio" || playable.kind === "audio" ? "audio" : "video"}.` : `Step through all ${slideCount} slides.`}>
              <div className="flex justify-center rounded-loose bg-brand-neutral-100 p-4 [&>*]:max-w-full"><AdVisual ad={ad} max={630} /></div>
            </Card>
          )}
          <Card title="Preview" description="The creative inside the platform UI. Platform text comes from the copy deck."><PreviewSwitcher ad={previewAd} /></Card>
          {siblings.length > 0 && (
            <Card title={`Other dimensions of ${ad.conceptKey}`} description="Same concept, other platforms and dimensions">
              <ul className="flex flex-wrap items-end gap-4">
                {siblings.map((s) => (
                  <li key={s.id} className="w-24"><Link href={adPath(origin, s.name, qs)} className="block space-y-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-periwinkle-500">
                    <span className="block overflow-hidden rounded-tight border border-line"><AdArt art={s.art} copy={s.copy} width={s.width} height={s.height} showCta={false} composition={s.composition} placementKey={s.placement} imageUrl={s.imageUrl} /></span>
                    <span className="block truncate text-xs text-brand-neutral-650" title={s.name}>{s.width}×{s.height} · {s.platform}</span>
                  </Link></li>
                ))}
              </ul>
            </Card>
          )}
        </div>

        <div className="min-w-0 space-y-6">
          {points.length > 0 ? (
            <>
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 xl:grid-cols-2">
                <Stat dense label="Impressions" value={fmtCompact(t.impressions)} />
                <Stat dense label="CTR" value={fmtPct(r.ctr)} sub={fatigue && fatigue.level !== "healthy" ? `−${fatigue.declinePct.toFixed(0)}% from peak` : undefined} />
                <Stat dense label="CPC" value={r.cpc === undefined ? "—" : fmtMoney(r.cpc, 2)} />
                <Stat dense label="Spend" value={fmtMoney(t.spend)} />
                <Stat dense label="Conversions" value={t.conversions.toLocaleString("en-US")} />
                <Stat dense label="Cost / conv." value={r.cpa === undefined ? "—" : fmtMoney(r.cpa, 2)} />
              </div>
              <Card title="Click-through rate" description={fatigue ? `7-day rolling CTR, peak ${fmtPct(fatigue.peakCtr)}, now ${fmtPct(fatigue.currentCtr)}` : "Daily CTR"}>
                <LineChart label={`CTR over time for ${ad.name}`} unit="pct" series={[{ name: rolling.length ? "7-day CTR" : "Daily CTR", color: PLATFORM_COLOR[ad.platform], points: rolling.length ? rolling : ctr }]} area />
              </Card>
              <Card title="Impressions per day"><LineChart label={`Daily impressions for ${ad.name}`} unit="compact" series={[{ name: "Impressions", color: "#908D89", points: impressions }]} height={170} area /></Card>
            </>
          ) : (
            <Card title="Performance"><p className="text-sm text-brand-neutral-650">{periodRows.length ? "Daily data not available. This ad only has weekly, monthly or quarterly totals; upload a daily report for best results." : ad.status === "draft" ? "This ad hasn't launched yet. Upload performance once it goes live and it will appear here." : "No data available. No performance has been uploaded for this ad yet."}</p></Card>
          )}
          {PERIODS.filter((p) => periodRows.some((r) => r.period === p)).map((p) => (
            <Card key={p} title={`${p[0].toUpperCase() + p.slice(1)} totals`} description="From a report uploaded with this breakdown."><PeriodTable period={p} rows={periodRows} /></Card>
          ))}

          <Card title="Scorecard" actions={<Link href="/scorecards" className="text-xs font-medium text-brand-green-600 hover:underline">Open scorecards</Link>}>
            {card?.state === "scored" ? (
              <div className="space-y-4">
                <BandChip band={card.score.band} percent={card.score.percent} />
                <ul className="space-y-2 text-sm">
                  {CRITERIA.map(([k, label]) => {
                    const v = card.criteria[k];
                    return (
                      <li key={k} className="flex items-center gap-2">
                        {v === null ? <span aria-hidden className="w-4 text-center text-brand-neutral-550">—</span> : v ? <CircleCheck aria-hidden className="size-4 text-brand-green-600" /> : <CircleX aria-hidden className="size-4 text-brand-red-500" />}
                        <span className="flex-1">{label}{(notes as Record<string, { reason: string; source: string } | undefined>)[k] && <span className="block text-xs text-brand-neutral-650">{(notes as Record<string, { source: string }>)[k].source === "ai" ? "Rated by AI" : "From the DAM"}: {(notes as Record<string, { reason: string }>)[k].reason}</span>}</span>
                        <span className="text-xs tabular-nums text-brand-neutral-650">{v === null ? "n/a" : `${v ? MAX_POINTS[k] : 0}/${MAX_POINTS[k]}`}</span>
                      </li>
                    );
                  })}
                </ul>
              </div>
            ) : card?.state === "no-data" ? (
              <div className="space-y-2"><NoDataChip /><p className="text-sm text-brand-neutral-650">No performance has been uploaded for this ad, so it can&apos;t be scored. Upload a report that includes it and its score will appear here.</p></div>
            ) : card?.state === "too-early" ? (
              <div className="space-y-2"><TooEarlyChip /><p className="text-sm text-brand-neutral-650">Learning phase: {card.daysLive}/{card.gate.minDays} days and {card.impressions.toLocaleString("en-US")}/{card.gate.minImpressions.toLocaleString("en-US")} impressions. The score is withheld until both are met.</p></div>
            ) : <p className="text-sm text-brand-neutral-650">Not scored: this ad hasn&apos;t launched.</p>}
          </Card>
        </div>
      </div>

      <div className="mt-6 grid gap-6 lg:grid-cols-2">
        <Card title="Copy" description={sheetCopy.length ? `From the Copy & LP Repository · ${ad.campaign ?? sheetCopy[0].campaign ?? ""}` : `From the copy deck · ${ad.campaign}`}>
          {sheetCopy.length ? (
            <div className="space-y-6">
              <CopyList rows={own} />
              {!own.length && <p className="text-sm text-brand-neutral-650">The sheet has no copy for {PLATFORM_LABEL[ad.platform] ?? ad.platform}; here is what it lists for this ad on other platforms.</p>}
              {others.length > 0 && <details className="text-sm" open={!own.length}><summary className="cursor-pointer text-xs font-medium text-brand-neutral-650">{own.length ? `Also on ${[...new Set(others.map((o) => o.platform))].join(", ")}` : "Other platforms"}</summary><div className="mt-4"><CopyList rows={others} showPlatform /></div></details>}
            </div>
          ) : copy ? (
            <dl className="space-y-4 text-sm">
              {([["In-image headline", copy.headline, undefined], ["Intro text", copy.intro, lim("intro")], ["Platform headline", copy.platformHeadline, lim("headline")], ["CTA", copy.cta, undefined], ["Landing page", copy.landing, undefined]] as [string, string, number | undefined][]).map(([k, v, max]) => (
                <div key={k}><dt className="text-xs font-medium text-brand-neutral-650">{k}</dt><dd className="mt-0">{v}{max !== undefined && <span className={`ml-2 text-xs tabular-nums ${v.length > max ? "text-brand-red-500" : "text-brand-neutral-550"}`}>{v.length}/{max}</span>}</dd></div>
              ))}
            </dl>
          ) : <p className="text-sm text-brand-neutral-650">No copy linked.</p>}
        </Card>
        <Card title="Tags" description={`Persona, funnel stage, and targeting used in filters and reports${ad.templateName ? ` · Template: ${ad.templateName}` : ""}`}><EditGate notice={false}><TagEditor key={JSON.stringify(ad.tags)} name={ad.name} tags={ad.tags} taxonomy={ws.taxonomy} /></EditGate></Card>
      </div>
      <p className="mt-6 text-xs text-brand-neutral-550">Launched {fmtLaunch(ad.launchedAt, ad.launchMonthOnly)}{ad.pausedAt ? ` · paused ${fmtDate(ad.pausedAt)}` : ""}</p>
    </>
  );
}

export function AdDetail({ name, origin, searchParams }: { name: Promise<string>; origin: Origin | Promise<Origin>; searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  return (
    <Loadable>
      <Resolved name={name} origin={origin} searchParams={searchParams} />
    </Loadable>
  );
}

async function Resolved({ name, origin, searchParams }: { name: Promise<string>; origin: Origin | Promise<Origin>; searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  return <Content name={await name} origin={await origin} qs={carriedQuery(await searchParams)} />;
}

export const adTitle = (name: string) => ({ title: `${decodeURIComponent(name)} · Ad Studio` });
