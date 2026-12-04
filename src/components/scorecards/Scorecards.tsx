"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { CircleCheck, CircleX } from "lucide-react";
import { rateAdsAction, saveManualChecks } from "@/app/actions";
import { useRouter } from "next/navigation";
import { mergeChecks, type Assessments } from "@/lib/scorecard/infer";
import { useCanEdit } from "@/components/auth/me";
import { UploadPerformance } from "./UploadPerformance";
import { AdThumb } from "@/components/ads/AdThumb";
import { BandChip, PlatformBadge, StatusChip, UnscoredChip } from "@/components/ads/badges";
import { Button } from "@/components/ui/button-1";
import { EmptyState, Stat } from "@/components/ui/primitives";
import type { AdRecord } from "@/lib/ads/types";
import type { Totals } from "@/lib/metrics/csv";
import { buildScorecard, daysLive, type Benchmark, type ManualChecks, type ManualCriterion, type Scorecard } from "@/lib/scorecard/build";
import { platformKeys } from "@/lib/specs/platforms";
import { PLATFORM_LABEL } from "@/lib/ui/colors";
import { BAND_LABEL, MAX_POINTS, type Band, type Criterion, type LearningGate } from "@/lib/scorecard/score";

const CRITERIA: { key: Criterion; label: string; manual?: boolean }[] = [
  { key: "campaignActive", label: "Part of an active campaign", manual: true },
  { key: "landingPageClear", label: "Landing page messaging is clear", manual: true },
  { key: "ctaMatch", label: "CTA matches landing page", manual: true },
  { key: "icpMatch", label: "Messaging is ICP-specific and targeting matches", manual: true },
  { key: "underNinetyDays", label: "In market under 90 days" },
  { key: "primaryMetrics", label: "Primary metrics beat benchmarks" },
  { key: "secondaryMetrics", label: "Secondary metrics beat benchmarks" },
  { key: "topPerformer", label: "Top performer in its group" },
];

const BANDS: Band[] = ["keep-scale", "monitor-optimize", "optimize-test", "refresh-pause"];
const markLabel = (v: boolean | null) => (v === null ? "not applicable" : v ? "met" : "not met");
const PAGE = 12;
const sel = "h-9 rounded-tight border border-brand-neutral-250 bg-white px-2 text-sm";

/** Where a manual criterion's answer came from, in a line under it. */
function noteFor(human: boolean | undefined, auto?: Assessments[ManualCriterion]): string {
  if (!auto) return "";
  const by = auto.source === "ai" ? "AI" : "the DAM";
  if (human !== undefined && human !== auto.value) return `Changed by a person. ${by === "AI" ? "The AI" : "The DAM"} said ${auto.value ? "yes" : "no"}: ${auto.reason}`;
  return `${auto.source === "ai" ? "Rated by AI" : "From the DAM"}: ${auto.reason}`;
}

function Mark({ result }: { result: boolean | null }) {
  if (result === null) return <span aria-hidden>—</span>;
  const Icon = result ? CircleCheck : CircleX;
  return <Icon aria-hidden className={`size-4 shrink-0 ${result ? "text-brand-green-600" : "text-brand-red-500"}`} />;
}

export function Scorecards({ ads, benchmarks, totals, checks, assess, today, gate, period }: { ads: AdRecord[]; benchmarks: Benchmark[]; totals: Record<string, Totals>; checks: Record<string, ManualChecks>; assess: Record<string, Assessments>; today: string; gate: LearningGate; period: string }) {
  const [manual, setManual] = useState<Record<string, ManualChecks>>(checks);
  const [msg, setMsg] = useState("");
  const [platform, setPlatform] = useState("");
  const [status, setStatus] = useState("live");
  const [band, setBand] = useState("");
  const [sort, setSort] = useState("score-asc");
  const [limit, setLimit] = useState(PAGE);
  const router = useRouter();
  const canEdit = useCanEdit();
  const [rating, setRating] = useState("");
  const [tried, setTried] = useState<Set<string>>(new Set());
  const effective = (name: string) => mergeChecks(manual[name] ?? {}, assess[name] ?? {});

  const toggle = async (name: string, k: ManualCriterion) => {
    const prev = manual[name] ?? {};
    const next = { ...prev, [k]: !effective(name)[k] };
    setManual((m) => ({ ...m, [name]: next }));
    try {
      const res = await saveManualChecks({ name, checks: { [k]: next[k] } });
      if (!res.ok) throw new Error("not found");
    } catch {
      setManual((m) => ({ ...m, [name]: prev }));
      setMsg(`Couldn't save the check for ${name}. Try again.`);
    }
  };

  const cards = useMemo(() => {
    const launched = ads.filter((a) => a.status !== "draft");
    const groups = new Map<string, AdRecord[]>();
    for (const a of launched) groups.set(`${a.platform}|${a.tags.funnel}`, [...(groups.get(`${a.platform}|${a.tags.funnel}`) ?? []), a]);
    return launched.map((ad) => {
      const peers = (groups.get(`${ad.platform}|${ad.tags.funnel}`) ?? []).filter((p) => p.id !== ad.id).map((p) => ({ ad: p, totals: totals[p.name] }));
      return { ad, card: buildScorecard({ ad, totals: totals[ad.name], benchmarks, manual: effective(ad.name), peers, today, gate }) as Scorecard };
    });
  }, [ads, totals, manual, assess, benchmarks, today, gate]);  // eslint-disable-line react-hooks/exhaustive-deps

  const inScope = cards.filter((c) => (!platform || c.ad.platform === platform) && (!status || c.ad.status === status));
  const counts = new Map<string, number>();
  for (const c of inScope) {
    const k = c.card.state === "scored" ? c.card.score.band : c.card.state;
    counts.set(k, (counts.get(k) ?? 0) + 1);
  }
  const shown = inScope
    .filter((c) => !band || (band === "too-early" || band === "no-data" ? c.card.state === band : c.card.state === "scored" && c.card.score.band === band))
    .sort((a, b) => {
      const sa = a.card.state === "scored" ? a.card.score.percent : 101;
      const sb = b.card.state === "scored" ? b.card.score.percent : 101;
      if (sort === "name") return a.ad.name.localeCompare(b.ad.name);
      return (sort === "score-asc" ? sa - sb : sb - sa) || a.ad.name.localeCompare(b.ad.name);
    });
  const visible = shown.slice(0, limit);
  const reset = () => setLimit(PAGE);

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-2 gap-4 md:grid-cols-3 xl:grid-cols-6">
        {BANDS.map((b) => (
          <button key={b} type="button" onClick={() => { setBand(band === b ? "" : b); reset(); }} aria-pressed={band === b} className={`rounded-tight text-left focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-periwinkle-500 ${band === b ? "ring-2 ring-brand-green-600" : ""}`}>
            <Stat label={BAND_LABEL[b]} value={String(counts.get(b) ?? 0)} sub={{ "keep-scale": "90–100%", "monitor-optimize": "70–89%", "optimize-test": "50–69%", "refresh-pause": "below 50%" }[b]} />
          </button>
        ))}
        <button type="button" onClick={() => { setBand(band === "too-early" ? "" : "too-early"); reset(); }} aria-pressed={band === "too-early"} className={`rounded-tight text-left focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-periwinkle-500 ${band === "too-early" ? "ring-2 ring-brand-green-600" : ""}`}>
          <Stat label="Too early" value={String(counts.get("too-early") ?? 0)} sub={`under ${gate.minDays} days or ${gate.minImpressions.toLocaleString("en-US")} impr.`} />
        </button>
        <button type="button" onClick={() => { setBand(band === "no-data" ? "" : "no-data"); reset(); }} aria-pressed={band === "no-data"} className={`rounded-tight text-left focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-periwinkle-500 ${band === "no-data" ? "ring-2 ring-brand-green-600" : ""}`}>
          <Stat label="No data" value={String(counts.get("no-data") ?? 0)} sub="no performance uploaded" />
        </button>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-4 rounded-loose border border-brand-neutral-200 bg-white p-4">
        <p className="text-sm text-brand-neutral-650">Upload a LinkedIn export and Ad Studio matches or adds the ads in it, then updates their numbers.</p>
        <UploadPerformance />
      </div>
      {msg && <p className="text-sm" role="status">{msg}</p>}
      {canEdit && (() => {
        const todo = inScope.filter((c) => !tried.has(c.ad.name) && assess[c.ad.name]?.landingPageClear === undefined && assess[c.ad.name]?.ctaMatch === undefined && assess[c.ad.name]?.icpMatch === undefined).map((c) => c.ad.name);
        const run = async () => {
          const queue = [...todo];
          let done = 0, skipped = 0;
          while (queue.length) {
            const batch = queue.splice(0, 4);
            setRating(`Rating ${done + skipped + 1}–${done + skipped + batch.length} of ${todo.length}…`);
            const r = await rateAdsAction(batch).catch(() => ({ ok: false, rated: [] as string[], skipped: batch, error: "The AI didn't respond." }));
            if (!r.ok) { setRating(r.error ?? "Couldn't rate."); setTried((t) => new Set([...t, ...batch])); router.refresh(); return; }
            done += r.rated.length; skipped += r.skipped.length;
            setTried((t) => new Set([...t, ...batch]));
          }
          setRating(`Rated ${done} ${done === 1 ? "ad" : "ads"}${skipped ? `; ${skipped} had no copy or landing page to go on` : ""}. Tick or untick any box to correct it.`);
          router.refresh();
        };
        return (
          <div className="flex flex-wrap items-center justify-between gap-4 rounded-loose border border-brand-neutral-200 bg-white p-4">
            <p className="text-sm text-brand-neutral-650" role="status">{rating || "Campaign comes from the DAM. The AI rates landing page, CTA and ICP from each ad's copy, landing page and targeting. Anything you tick or untick overrides it."}</p>
            <Button variant="outline" onClick={run} disabled={!todo.length || (!!rating && rating.endsWith("…"))}>Rate {todo.length || ""} unrated with AI</Button>
          </div>
        );
      })()}

      <div className="flex flex-wrap items-end gap-4 rounded-loose border border-brand-neutral-200 bg-white p-4">
        <label className="text-xs font-medium text-brand-neutral-650">Platform<select value={platform} onChange={(e) => { setPlatform(e.target.value); reset(); }} className={`${sel} mt-0 block`}><option value="">All</option>{platformKeys().map((p) => <option key={p} value={p}>{PLATFORM_LABEL[p]}</option>)}</select></label>
        <label className="text-xs font-medium text-brand-neutral-650">Status<select value={status} onChange={(e) => { setStatus(e.target.value); reset(); }} className={`${sel} mt-0 block capitalize`}><option value="">All</option>{["live", "paused", "retired"].map((p) => <option key={p}>{p}</option>)}</select></label>
        <label className="text-xs font-medium text-brand-neutral-650">Band<select value={band} onChange={(e) => { setBand(e.target.value); reset(); }} className={`${sel} mt-0 block`}><option value="">All</option>{BANDS.map((b) => <option key={b} value={b}>{BAND_LABEL[b]}</option>)}<option value="too-early">Too early</option><option value="no-data">No data available</option></select></label>
        <label className="text-xs font-medium text-brand-neutral-650">Sort<select value={sort} onChange={(e) => setSort(e.target.value)} className={`${sel} mt-0 block`}><option value="score-asc">Lowest score first</option><option value="score-desc">Highest score first</option><option value="name">Name</option></select></label>
        <p className="ml-auto text-sm text-brand-neutral-650" aria-live="polite">{shown.length} scorecards · {period}</p>
      </div>

      {shown.length === 0 && <EmptyState title="No scorecards match" body="Try a different platform, status or band." />}

      <div className="grid gap-4 xl:grid-cols-2">
        {visible.map(({ ad, card }) => (
          <article key={ad.id} className="min-w-0 space-y-4 rounded-loose border border-brand-neutral-200 bg-white p-4">
            <header className="flex items-start gap-4">
              <Link href={`/gallery/${ad.name}`} className="shrink-0" aria-label={`Open ${ad.name}`}><AdThumb ad={ad} w={72} h={56} /></Link>
              <div className="min-w-0 flex-1">
                <h3 className="truncate text-sm font-semibold"><Link href={`/gallery/${ad.name}`} className="hover:underline">{ad.name}</Link></h3>
                <p className="mt-0 flex flex-wrap items-center gap-x-4 gap-y-0"><PlatformBadge platform={ad.platform} /><StatusChip status={ad.status} /><span className="text-xs text-brand-neutral-650">{ad.tags.funnel} · {daysLive(ad, today)} days live</span></p>
              </div>
              {card.state === "scored" ? <BandChip band={card.score.band} percent={card.score.percent} /> : <UnscoredChip state={card.state} />}
            </header>
            {card.state === "no-data" && <p className="text-xs text-brand-neutral-650">No data available. No performance has been uploaded for this ad.</p>}
            {card.state === "too-early" && <p className="text-xs text-brand-neutral-650">Still in the learning phase ({card.daysLive}/{card.gate.minDays} days, {card.impressions.toLocaleString("en-US")}/{card.gate.minImpressions.toLocaleString("en-US")} impressions). The score is withheld until both are met.</p>}
            <ul className="space-y-0 text-sm">
              {CRITERIA.map((c) => {
                const result = card.state === "scored" ? card.criteria[c.key] : null;
                const note = c.manual ? noteFor(manual[ad.name]?.[c.key as ManualCriterion], assess[ad.name]?.[c.key as ManualCriterion]) : "";
                return (
                  <li key={c.key}>
                    <div className="flex items-center gap-2">
                    {c.manual ? (
                      <label className="flex flex-1 items-center gap-2"><input type="checkbox" checked={!!effective(ad.name)[c.key as ManualCriterion]} onChange={() => toggle(ad.name, c.key as ManualCriterion)} className="accent-brand-green-600" /><span>{c.label}</span></label>
                    ) : <span className="flex-1 text-brand-neutral-800">{c.label}</span>}
                    {card.state === "scored" && (
                      <span className="flex w-20 items-center justify-end gap-2 text-xs tabular-nums text-brand-neutral-650"><Mark result={result} /><span className="sr-only">{markLabel(result)}</span>{result === null ? "" : `${result ? MAX_POINTS[c.key] : 0}/${MAX_POINTS[c.key]}`}</span>
                    )}
                    </div>
                    {note && <p className="ml-6 text-xs text-brand-neutral-650">{note}</p>}
                  </li>
                );
              })}
            </ul>
            {card.state === "scored" && <p className="text-xs text-brand-neutral-550">{card.score.earned}/{card.score.possible} pts · — means no benchmark or peers, excluded from the total</p>}
          </article>
        ))}
      </div>
      {shown.length > visible.length && <div className="flex justify-center"><Button variant="outline" onClick={() => setLimit((l) => l + PAGE)}>Show more ({shown.length - visible.length} remaining)</Button></div>}
    </div>
  );
}
