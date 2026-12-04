"use client";

import { useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { FileUp, Info, LoaderCircle, TriangleAlert, Upload, X } from "lucide-react";
import { importPerformance } from "@/app/actions";
import type { Conflict, ImportSummary2 } from "@/lib/db/performance-import";
import { readReportFile } from "@/lib/metrics/read-file";
import type { Report } from "@/lib/metrics/readers";
import { Tip } from "@/components/ui/tip";
import { fmtCompact, fmtMoney } from "@/lib/format";
import { PLATFORM_LABEL } from "@/lib/ui/colors";

/** Rows per request. Server actions cap the body at 4 MB, so big files go up in parts. */
const CHUNK_ROWS = 10_000;
const sel = "h-10 w-full rounded-tight border border-control bg-card px-4 text-sm text-ink";

type Stage =
  | { name: "idle" }
  | { name: "working"; text: string }
  | { name: "asking"; conflicts: Conflict[] }
  | { name: "done"; summary: ImportSummary2; notes: string[]; asOf?: string }
  | { name: "error"; text: string };

interface Run { report: Report; batchId: string; fileName: string; at: number; total: ImportSummary2 | null }

const add = (a: ImportSummary2 | null, b: ImportSummary2): ImportSummary2 =>
  !a ? b : {
    ...b,
    days: a.days + b.days, keptDays: a.keptDays + b.keptDays, updatedDays: a.updatedDays + b.updatedDays,
    matched: a.matched + b.matched, created: a.created + b.created, createdNames: [...a.createdNames, ...b.createdNames].slice(0, 5),
    skipped: [...new Map([...a.skipped, ...b.skipped].map((k) => [k.name, k])).values()],
    spend: a.spend + b.spend, impressions: a.impressions + b.impressions, conversions: a.conversions + b.conversions,
  };

/**
 * One button, one file. Drop a platform export (CSV or xlsx) and the ads in it are matched or created automatically.
 * Where a day already has numbers the newer report wins, so the only question is an ad that could be two different ones.
 */
export function UploadPerformance({ label = "Upload performance", variant = "secondary" }: { label?: string; variant?: "primary" | "secondary" }) {
  const router = useRouter();
  const dialog = useRef<HTMLDialogElement>(null);
  const [stage, setStage] = useState<Stage>({ name: "idle" });
  const [run, setRun] = useState<Run | null>(null);
  const [pick, setPick] = useState<Record<string, string>>({});
  const [over, setOver] = useState(false);

  const open = () => { setStage({ name: "idle" }); setRun(null); dialog.current?.showModal(); };
  const close = () => dialog.current?.close();

  const send = async (r: Run, decisions?: { pick?: Record<string, string> }) => {
    const { report } = r;
    // Ads together, so each part of a big file touches mostly its own ads.
    const rows = [...report.rows].sort((x, y) => (x.externalId ?? x.adName).localeCompare(y.externalId ?? y.adName));
    const parts = Math.max(1, Math.ceil(rows.length / CHUNK_ROWS));
    const typed = report.kind === "conversions" || report.platform !== "linkedin";
    let total = r.total;
    try {
      for (let i = r.at; i < parts; i++) {
        setStage({ name: "working", text: `Importing ${rows.length.toLocaleString("en-US")} daily rows for ${report.ads.length.toLocaleString("en-US")} ads${parts > 1 ? ` (part ${i + 1} of ${parts})` : ""}…` });
        const part = rows.slice(i * CHUNK_ROWS, (i + 1) * CHUNK_ROWS);
        const keys = new Set(part.map((x) => x.externalId ?? x.adName));
        const res = await importPerformance({
          platform: report.platform, rows: part, ads: report.ads.filter((a) => keys.has(a.key)), decisions,
          meta: { kind: report.kind, period: report.period, asOf: report.asOf, typed, batchId: r.batchId, fileName: r.fileName },
        });
        if (res.status === "needs-decisions") {
          setRun({ ...r, at: i, total });
          setPick((p) => ({ ...Object.fromEntries(res.conflicts.map((c) => [c.key, c.options[0]])), ...p }));
          setStage({ name: "asking", conflicts: res.conflicts });
          return;
        }
        total = add(total, res.summary);
      }
      setStage({ name: "done", summary: total!, notes: report.notes, asOf: report.asOf });
      router.refresh();
    } catch {
      setStage({ name: "error", text: "The import failed on the server. Parts that were already saved are in the import log; upload the file again to finish (it is safe to repeat)." });
    }
  };

  const onFile = async (file: File | undefined) => {
    if (!file) return;
    setStage({ name: "working", text: "Reading the file…" });
    try {
      const report = await readReportFile(file);
      if (report.error) return setStage({ name: "error", text: report.error });
      const r: Run = { report, batchId: crypto.randomUUID(), fileName: file.name, at: 0, total: null };
      setRun(r);
      await send(r);
    } catch {
      setStage({ name: "error", text: "That file couldn't be read." });
    }
  };

  const answer = () => { if (run && stage.name === "asking") void send(run, { pick }); };

  return (
    <>
      <button type="button" onClick={open} className={`btn btn-md ${variant === "primary" ? "btn-primary" : "btn-secondary"}`}><Upload aria-hidden /> {label}</button>
      <dialog ref={dialog} aria-labelledby="upload-title" className="m-auto w-[min(40rem,calc(100%-2rem))] rounded-loose border border-brand-neutral-200 bg-card p-0 text-ink backdrop:bg-black/40">
        <div className="flex items-center justify-between border-b border-brand-neutral-200 p-4">
          <h2 id="upload-title" className="text-lg font-semibold">Upload performance</h2>
          <button type="button" onClick={close} aria-label="Close" className="btn btn-sm btn-ghost"><X aria-hidden /></button>
        </div>

        <div className="p-6">
          {stage.name === "idle" && (
            <>
              <label
                onDragOver={(e) => { e.preventDefault(); setOver(true); }}
                onDragLeave={() => setOver(false)}
                onDrop={(e) => { e.preventDefault(); setOver(false); void onFile(e.dataTransfer.files[0]); }}
                className={`flex cursor-pointer flex-col items-center gap-2 rounded-loose border-2 border-dashed p-8 text-center has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-brand-periwinkle-500 ${over ? "border-brand-green-600 bg-brand-neutral-100" : "border-brand-neutral-250"}`}
              >
                <FileUp className="size-8 text-muted" aria-hidden />
                <span className="text-sm font-medium">Drop your export here, or click to choose a file</span>
                <span className="text-xs text-muted">LinkedIn (ad performance or conversion report), YouTube/DV360 (metrics or conversions) and Trade Desk. CSV or xlsx, any breakdown (weekly, monthly and quarterly are kept apart from the daily numbers).</span>
                <input type="file" accept=".csv,.tsv,.txt,.xlsx,text/csv" className="sr-only" aria-label="Choose a performance export" onChange={(e) => { void onFile(e.target.files?.[0]); e.target.value = ""; }} />
              </label>
              <p className="mt-4 text-xs text-muted">Ads in the file are matched to Ad Studio ads by their saved link, their name, or their concept, month and size. Ads Ad Studio doesn&apos;t have yet are added, with format, size, stage and geo read from their names. Where a day already has numbers, the report generated most recently wins, so an old export can&apos;t overwrite a newer one.</p>
            </>
          )}

          {stage.name === "working" && (
            <p className="flex items-center gap-2 text-sm" role="status"><LoaderCircle className="size-4 animate-spin" aria-hidden /> {stage.text}</p>
          )}

          {stage.name === "error" && (
            <div role="alert">
              <p className="flex items-start gap-2 text-sm text-brand-red-500"><TriangleAlert className="mt-0 size-4 shrink-0" aria-hidden /> {stage.text}</p>
              <button type="button" onClick={() => setStage({ name: "idle" })} className="btn btn-md btn-secondary mt-4">Try another file</button>
            </div>
          )}

          {stage.name === "asking" && (
            <div className="space-y-6">
              <p className="text-sm text-muted">Everything else in the file was clear. The rest continues once you answer.</p>
              {stage.conflicts.map((c) => (
                <label key={c.key} className="block text-sm">
                  <span className="font-medium">Which ad is “{c.name}”?</span>
                  <select value={pick[c.key] ?? ""} onChange={(e) => setPick((p) => ({ ...p, [c.key]: e.target.value }))} className={`${sel} mt-2`}>
                    {c.options.map((o) => <option key={o} value={o}>{o}</option>)}
                    <option value="__new__">None of these: add it as a new ad</option>
                  </select>
                </label>
              ))}
              <div className="flex gap-2">
                <button type="button" onClick={answer} className="btn btn-md btn-primary">Continue</button>
                <button type="button" onClick={() => setStage({ name: "idle" })} className="btn btn-md btn-secondary">Cancel</button>
              </div>
            </div>
          )}

          {stage.name === "done" && <Done summary={stage.summary} notes={stage.notes} asOf={stage.asOf} onClose={close} />}
        </div>
      </dialog>
    </>
  );
}

function Done({ summary: s, notes, asOf, onClose }: { summary: ImportSummary2; notes: string[]; asOf?: string; onClose: () => void }) {
  const plat = (PLATFORM_LABEL as Record<string, string>)[s.platform] ?? s.platform.toUpperCase();
  return (
    <div className="space-y-4" role="status">
      <p className="text-sm font-medium">
        {s.kind === "conversions"
          ? `Imported ${s.conversions.toLocaleString("en-US")} ${plat} conversions across ${s.days.toLocaleString("en-US")} ad-${s.period === "daily" ? "days" : `${s.period} periods`}.`
          : `Imported ${s.days.toLocaleString("en-US")} ${s.period === "daily" ? "days" : `${s.period} ad-periods`} of ${plat} performance: ${fmtMoney(s.spend)} spend, ${fmtCompact(s.impressions)} impressions.`}
      </p>
      <ul className="list-disc space-y-2 pl-4 text-sm text-muted">
        <li>{s.matched.toLocaleString("en-US")} ads matched to ads already in Ad Studio</li>
        {s.created > 0 && <li>{s.created.toLocaleString("en-US")} new ads added{s.createdNames.length ? ` (e.g. ${s.createdNames[0]})` : ""}</li>}
        {s.updatedDays > 0 && <li>{s.updatedDays.toLocaleString("en-US")} days already had numbers and were updated{asOf ? ` from the report generated ${asOf}` : ""}</li>}
        {s.keptDays > 0 && <li>{s.keptDays.toLocaleString("en-US")} days kept as stored, because they came from a newer report</li>}
        {s.skipped.length > 0 && <li>{s.skipped.length.toLocaleString("en-US")} skipped</li>}
        {s.period !== "daily" && (
          <li>
            <Tip label="Upload a daily report for best results"><span className="inline-flex items-center gap-2 font-medium text-ink"><Info className="size-4" aria-hidden /> {s.period[0].toUpperCase() + s.period.slice(1)} data detected</span></Tip>
            . Daily exports power the trend charts, fatigue checks and day-level scoring; {s.period} totals are stored separately, shown under Performance → By period, and don&apos;t feed those.
          </li>
        )}
        {notes.map((n) => <li key={n}>{n}</li>)}
      </ul>
      {s.skipped.length > 0 && (
        <details className="text-xs text-muted">
          <summary className="cursor-pointer">Why were some skipped?</summary>
          <ul className="mt-2 max-h-40 space-y-2 overflow-auto">
            {s.skipped.slice(0, 50).map((k) => <li key={k.name}><span className="font-medium text-ink">{k.name}</span>: {k.reason}</li>)}
          </ul>
        </details>
      )}
      <div className="flex gap-2">
        <Link href="/gallery" className="btn btn-md btn-primary" onClick={onClose}>View ads</Link>
        <button type="button" onClick={onClose} className="btn btn-md btn-secondary">Done</button>
      </div>
    </div>
  );
}
