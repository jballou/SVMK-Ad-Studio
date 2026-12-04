"use client";
import { useCanEdit } from "@/components/auth/me";

import { useRef, useState } from "react";
import { FileUp, LoaderCircle, TriangleAlert, Upload, X } from "lucide-react";
import { useRouter } from "next/navigation";
import { importCalendarAction, importCampaignIndexAction, importDamAdsAction, importLandingPagesAction } from "@/app/actions";
import { decodeExport, detectDelimiter, parseCsv } from "@/lib/metrics/csv";
import { detectSheet, parseAdRepository, parseCalendar, parseCampaignIndex, parseLandingPages, thumbIndex, toObjects, type Obj, type Sheet, type Skipped } from "@/lib/import/dam";

type Stage = { name: "idle" } | { name: "working"; text: string } | { name: "done"; lines: string[]; skipped: Skipped[] } | { name: "error"; text: string };
const NAMES: Record<Sheet, string> = { ads: "Ad Repository", thumbs: "For Thumbnail Previews", landing: "Landing Page Repository", calendar: "Campaign Calendar", index: "Campaign Index" };
const batches = <T,>(a: T[], n: number) => Array.from({ length: Math.ceil(a.length / n) }, (_, i) => a.slice(i * n, i * n + n));
const n = (x: number) => x.toLocaleString("en-US");

/** Drop the sheet's tabs (File → Download → CSV, one per tab). Ad Repository + For Thumbnail Previews together give ads with pictures. */
function ImportDamInner() {
  const router = useRouter();
  const dialog = useRef<HTMLDialogElement>(null);
  const [stage, setStage] = useState<Stage>({ name: "idle" });
  const [over, setOver] = useState(false);

  const run = async (files: File[]) => {
    if (!files.length) return;
    try {
      const found: Partial<Record<Sheet, { rows: Obj[]; file: string }>> = {};
      const unknown: string[] = [];
      for (const f of files) {
        setStage({ name: "working", text: `Reading ${f.name}…` });
        const text = decodeExport(await f.arrayBuffer());
        const { headers, rows } = toObjects(parseCsv(text, detectDelimiter(text)));
        const kind = detectSheet(headers);
        if (kind) found[kind] = { rows, file: f.name }; else unknown.push(f.name);
      }
      if (!Object.keys(found).length) return setStage({ name: "error", text: `I couldn't tell which sheet tab ${unknown.join(", ")} is. Download the Ad Repository, For Thumbnail Previews, Campaign Index, Landing Page Repository or a Campaign Calendar tab as CSV.` });
      const lines: string[] = [];
      let skipped: Skipped[] = [];
      if (found.ads) {
        const parsed = parseAdRepository(found.ads.rows, thumbIndex(found.thumbs?.rows ?? []));
        skipped = parsed.skipped;
        let created = 0, updated = 0, pics = 0;
        const parts = batches(parsed.ads, 700);
        for (const [i, part] of parts.entries()) {
          setStage({ name: "working", text: `Importing ads (${i + 1} of ${parts.length})…` });
          const r = await importDamAdsAction(part);
          created += r.created; updated += r.updated; pics += r.withThumbnail;
        }
        lines.push(`${n(created)} ads added, ${n(updated)} existing ads filled in; ${n(pics)} have a thumbnail${found.thumbs ? "" : " (add the For Thumbnail Previews tab to get pictures)"}.`);
      } else if (found.thumbs) lines.push("The thumbnail tab only adds pictures to ads; drop it together with the Ad Repository tab.");
      if (found.index) {
        setStage({ name: "working", text: "Importing the Campaign Index…" });
        const parsed = parseCampaignIndex(found.index.rows);
        const r = await importCampaignIndexAction(parsed.rows);
        lines.push(`${n(r.saved)} campaign rows saved; ${n(r.adsMatched)} of their ads are in Ad Studio${r.adsMissing.length ? `, ${n(r.adsMissing.length)}${r.adsMissing.length === 20 ? "+" : ""} are not (e.g. ${r.adsMissing.slice(0, 3).join(", ")})` : ""}.${parsed.otherTabs ? ` ${n(parsed.otherTabs)} rows point at other repositories and were left out.` : ""}`);
      }
      if (found.landing) {
        setStage({ name: "working", text: "Importing landing pages…" });
        const pages = parseLandingPages(found.landing.rows);
        for (const part of batches(pages, 2000)) await importLandingPagesAction(part);
        lines.push(`${n(pages.length)} landing pages saved.`);
      }
      if (found.calendar) {
        setStage({ name: "working", text: "Importing the campaign calendar…" });
        const year = /20\d\d/.exec(found.calendar.file)?.[0] ?? String(new Date().getFullYear());
        const plans = parseCalendar(found.calendar.rows, year);
        await importCalendarAction(plans);
        lines.push(`${n(plans.length)} calendar rows saved for ${year}.`);
      }
      if (unknown.length) lines.push(`Not recognised, skipped: ${unknown.join(", ")}.`);
      setStage({ name: "done", lines, skipped });
      router.refresh();
    } catch {
      setStage({ name: "error", text: "The import failed. Nothing may have been saved for the last step; running it again is safe." });
    }
  };

  return (
    <>
      <button type="button" onClick={() => { setStage({ name: "idle" }); dialog.current?.showModal(); }} className="btn btn-sm btn-secondary"><Upload aria-hidden className="size-4" /> Import from the DAM sheet</button>
      <dialog ref={dialog} aria-labelledby="dam-title" className="m-auto w-[min(40rem,calc(100%-2rem))] rounded-loose border border-brand-neutral-200 bg-card p-0 text-ink backdrop:bg-black/40">
        <div className="flex items-center justify-between border-b border-brand-neutral-200 p-4">
          <h2 id="dam-title" className="text-lg font-semibold">Import from the DAM sheet</h2>
          <button type="button" onClick={() => dialog.current?.close()} aria-label="Close" className="btn btn-sm btn-ghost"><X aria-hidden /></button>
        </div>
        <div className="p-6">
          {stage.name === "idle" && (
            <>
              <label
                onDragOver={(e) => { e.preventDefault(); setOver(true); }} onDragLeave={() => setOver(false)}
                onDrop={(e) => { e.preventDefault(); setOver(false); void run([...e.dataTransfer.files]); }}
                className={`flex cursor-pointer flex-col items-center gap-2 rounded-loose border-2 border-dashed p-8 text-center has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-brand-periwinkle-500 ${over ? "border-brand-green-600 bg-brand-neutral-100" : "border-brand-neutral-250"}`}
              >
                <FileUp className="size-8 text-muted" aria-hidden />
                <span className="text-sm font-medium">Drop the CSV tabs here, or click to choose files</span>
                <span className="text-xs text-muted">In the sheet: File → Download → Comma-separated values, once per tab. Several at once is fine.</span>
                <input type="file" multiple accept=".csv,.tsv,.txt,text/csv" className="sr-only" aria-label="Choose DAM sheet CSV files" onChange={(e) => { void run([...(e.target.files ?? [])]); e.target.value = ""; }} />
              </label>
              <ul className="mt-4 list-disc space-y-2 pl-4 text-xs text-muted">
                <li><b className="font-medium text-ink">{NAMES.ads}</b> + <b className="font-medium text-ink">{NAMES.thumbs}</b>: ads with their pictures, campaign, file links, tags and status. Carousel slides become one ad.</li>
                <li><b className="font-medium text-ink">{NAMES.index}</b> (with the Ad Repository): groups ads into campaigns for the gallery.</li>
                <li><b className="font-medium text-ink">{NAMES.landing}</b>: the landing page list. <b className="font-medium text-ink">{NAMES.calendar}</b>: planned launches.</li>
                <li>Safe to repeat. Ads already in Ad Studio keep their status and platform; the sheet only fills in what&apos;s missing.</li>
              </ul>
            </>
          )}
          {stage.name === "working" && <p className="flex items-center gap-2 text-sm" role="status"><LoaderCircle className="size-4 animate-spin" aria-hidden /> {stage.text}</p>}
          {stage.name === "error" && (
            <div role="alert">
              <p className="flex items-start gap-2 text-sm text-brand-red-500"><TriangleAlert className="size-4 shrink-0" aria-hidden /> {stage.text}</p>
              <button type="button" onClick={() => setStage({ name: "idle" })} className="btn btn-md btn-secondary mt-4">Try again</button>
            </div>
          )}
          {stage.name === "done" && (
            <div className="space-y-4" role="status">
              <ul className="list-disc space-y-2 pl-4 text-sm">{stage.lines.map((l) => <li key={l}>{l}</li>)}</ul>
              {stage.skipped.length > 0 && (
                <details className="text-xs text-muted">
                  <summary className="cursor-pointer">{n(stage.skipped.length)} rows skipped. Why?</summary>
                  <ul className="mt-2 max-h-40 space-y-2 overflow-auto">{stage.skipped.slice(0, 100).map((k, i) => <li key={`${k.name}${i}`}><span className="font-medium text-ink">{k.name}</span>: {k.reason}</li>)}</ul>
                </details>
              )}
              <button type="button" onClick={() => dialog.current?.close()} className="btn btn-md btn-primary">Done</button>
            </div>
          )}
        </div>
      </dialog>
    </>
  );
}

export function ImportDam() {
  return useCanEdit() ? <ImportDamInner /> : null;
}
