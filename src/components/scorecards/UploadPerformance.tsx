"use client";
import { useCanEdit } from "@/components/auth/me";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Download, FileUp, Info, Plus, TriangleAlert, Upload, X } from "lucide-react";
import { importPerformance } from "@/app/actions";
import type { Conflict, ImportDecisions, ImportSummary2 } from "@/lib/db/performance-import";
import { readReportFile } from "@/lib/metrics/read-file";
import type { Report } from "@/lib/metrics/readers";
import { refreshUnmatched } from "@/components/shell/unmatched";
import { Tip } from "@/components/ui/tip";
import { LogoLoader } from "@/components/ui/logo-loader";
import { fmtCompact, fmtMoney } from "@/lib/format";
import { PLATFORM_LABEL } from "@/lib/ui/colors";

/** The working message with a running clock, and an honest note once it has been a while (the server answers once, so there's no live progress to show). */
function Working({ text }: { text: string }) {
  const [secs, setSecs] = useState(0);
  useEffect(() => {
    const t = setInterval(() => setSecs((n) => n + 1), 1000);
    return () => clearInterval(t);
  }, []);
  const hint = !/^Importing/.test(text) ? null : secs >= 40 ? "Still working. Ads that don't match by name are being checked with Gemini and Google Drive; this can take a couple of minutes for a big file." : secs >= 10 ? "Matching ads to Ad Studio, then saving their numbers…" : null;
  return (
    <div role="status" className="space-y-2">
      <p className="flex items-center gap-2 text-sm"><LogoLoader height={24} label="" /> {text} <span className="tabular-nums text-muted">{secs}s</span></p>
      {hint && <p className="text-xs text-muted">{hint}</p>}
    </div>
  );
}

/** Rows per request. Server actions cap the body at 4 MB, so big files go up in parts. */
const CHUNK_ROWS = 10_000;
const sel = "h-10 w-full rounded-tight border border-control bg-card px-4 text-sm text-ink";

type Stage =
  | { name: "idle" }
  | { name: "working"; text: string }
  | { name: "asking"; conflicts: Conflict[] }
  | { name: "done"; items: DoneItem[] }
  | { name: "error"; text: string };

interface Run { report: Report; batchId: string; fileName: string; at: number; total: ImportSummary2 | null; /** Set when this run re-imports a finished file (adding its missing ads). */ replace?: number }
interface DoneItem { fileName: string; report: Report; summary: ImportSummary2 }

const add = (a: ImportSummary2 | null, b: ImportSummary2): ImportSummary2 =>
  !a ? b : {
    ...b,
    days: a.days + b.days, keptDays: a.keptDays + b.keptDays, updatedDays: a.updatedDays + b.updatedDays,
    matched: a.matched + b.matched, created: a.created + b.created, createdNames: [...a.createdNames, ...b.createdNames].slice(0, 5),
    skipped: [...new Map([...a.skipped, ...b.skipped].map((k) => [k.name, k])).values()].sort((x, y) => (y.impressions ?? 0) - (x.impressions ?? 0)).slice(0, 1000),
    skippedTotal: a.skippedTotal + b.skippedTotal, aiMatched: (a.aiMatched ?? 0) + (b.aiMatched ?? 0),
    spend: a.spend + b.spend, impressions: a.impressions + b.impressions, conversions: a.conversions + b.conversions,
  };

/**
 * One button, one file. Drop a platform export (CSV or xlsx) and the ads in it are matched or created automatically.
 * Where a day already has numbers the newer report wins, so the only question is an ad that could be two different ones.
 */
function UploadPerformanceInner({ label = "Upload performance", variant = "secondary" }: { label?: string; variant?: "primary" | "secondary" }) {
  const router = useRouter();
  const dialog = useRef<HTMLDialogElement>(null);
  const [stage, setStage] = useState<Stage>({ name: "idle" });
  const [run, setRun] = useState<Run | null>(null);
  const [pick, setPick] = useState<Record<string, string>>({});
  const [over, setOver] = useState(false);
  const queue = useRef<File[]>([]);
  const items = useRef<DoneItem[]>([]);

  const open = () => { setStage({ name: "idle" }); setRun(null); queue.current = []; items.current = []; dialog.current?.showModal(); };
  const close = () => dialog.current?.close();

  const send = async (r: Run, decisions?: ImportDecisions) => {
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
      const item: DoneItem = { fileName: r.fileName, report, summary: total! };
      if (r.replace !== undefined) items.current = items.current.map((x, i) => (i === r.replace ? item : x));
      else items.current = [...items.current, item];
      if (queue.current.length) return await next();
      setStage({ name: "done", items: items.current });
      refreshUnmatched();
      router.refresh();
    } catch {
      setStage({ name: "error", text: "The import failed on the server. Parts that were already saved are in the import log; upload the file again to finish (it is safe to repeat)." });
    }
  };

  /** Reads and imports the next file in the queue; an ad that could be two different ones pauses it until answered. */
  const next = async (): Promise<void> => {
    const file = queue.current.shift();
    if (!file) return;
    setStage({ name: "working", text: `Reading ${file.name}…` });
    try {
      const report = await readReportFile(file);
      if (report.error) {
        items.current = [...items.current];
        queue.current = [];
        return setStage({ name: "error", text: `${file.name}: ${report.error}` });
      }
      const r: Run = { report, batchId: crypto.randomUUID(), fileName: file.name, at: 0, total: null };
      setRun(r);
      await send(r);
    } catch {
      queue.current = [];
      setStage({ name: "error", text: `${file.name} couldn't be read.` });
    }
  };

  const onFiles = async (list: FileList | File[] | null | undefined) => {
    const files = [...(list ?? [])];
    if (!files.length) return;
    queue.current = files;
    items.current = [];
    await next();
  };

  /** Re-imports one file with its unplaced ads added from their names. Numbers already saved are kept as they are (newest report wins). */
  const addMissing = (index: number) => {
    const item = items.current[index];
    if (!item) return;
    const r: Run = { report: item.report, batchId: crypto.randomUUID(), fileName: item.fileName, at: 0, total: null, replace: index };
    setRun(r);
    void send(r, { addMissing: true });
  };

  const answer = () => { if (run && stage.name === "asking") void send(run, { pick, ...(run.replace !== undefined ? { addMissing: true } : {}) }); };

  return (
    <>
      <button type="button" onClick={open} className={`btn btn-sm ${variant === "primary" ? "btn-primary" : "btn-secondary"}`}><Upload aria-hidden className="size-4" /> {label}</button>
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
                onDrop={(e) => { e.preventDefault(); setOver(false); void onFiles(e.dataTransfer.files); }}
                className={`flex cursor-pointer flex-col items-center gap-2 rounded-loose border-2 border-dashed p-8 text-center has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-brand-periwinkle-500 ${over ? "border-brand-green-600 bg-brand-neutral-100" : "border-brand-neutral-250"}`}
              >
                <FileUp className="size-8 text-muted" aria-hidden />
                <span className="text-sm font-medium">Drop your exports here, or click to choose files</span>
                <span className="text-xs text-muted">LinkedIn (ad performance or conversion report), Meta, Reddit, YouTube/DV360 (metrics or conversions) and Trade Desk. CSV or xlsx, any breakdown (weekly, monthly and quarterly are kept apart from the daily numbers).</span>
                <input type="file" multiple accept=".csv,.tsv,.txt,.xlsx,text/csv" className="sr-only" aria-label="Choose performance exports" onChange={(e) => { void onFiles(e.target.files); e.target.value = ""; }} />
              </label>
              <p className="mt-4 text-xs text-muted">Ads in the file are matched to Ad Studio ads by their saved link, their name, or their concept, month and dimensions. Ads Ad Studio doesn&apos;t have yet are added, with format, size, stage and geo read from their names. Where a day already has numbers, the report generated most recently wins, so an old export can&apos;t overwrite a newer one.</p>
            </>
          )}

          {stage.name === "working" && <Working key={stage.text} text={stage.text} />}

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

          {stage.name === "done" && (
            <div className="space-y-8">
              {stage.items.map((it, i) => <Done key={`${it.fileName}-${i}`} item={it} many={stage.items.length > 1} onAdd={() => addMissing(i)} onClose={close} last={i === stage.items.length - 1} />)}
            </div>
          )}
        </div>
      </dialog>
    </>
  );
}

const csvCell = (v: string | number | boolean | undefined) => `"${String(v ?? "").replace(/"/g, '""')}"`;
function downloadGap(item: DoneItem) {
  const lines = [["Ad name", "Impressions", "Can be added from its name", "Why it was left out"].map(csvCell).join(",")];
  for (const k of item.summary.skipped) lines.push([k.name, k.impressions ?? "", k.addable ? "yes" : "no", k.reason].map(csvCell).join(","));
  const url = URL.createObjectURL(new Blob([lines.join("\n")], { type: "text/csv" }));
  const a = Object.assign(document.createElement("a"), { href: url, download: `${item.summary.platform}-ads-not-placed.csv` });
  a.click();
  URL.revokeObjectURL(url);
}

function Done({ item, many, last, onAdd, onClose }: { item: DoneItem; many: boolean; last: boolean; onAdd: () => void; onClose: () => void }) {
  const { summary: s, report } = item;
  const { notes, asOf } = { notes: report.notes, asOf: report.asOf };
  const plat = (PLATFORM_LABEL as Record<string, string>)[s.platform] ?? s.platform.toUpperCase();
  const totalImpr = report.ads.reduce((a, x) => a + x.impressions, 0);
  const lostImpr = s.skipped.reduce((a, k) => a + (k.impressions ?? 0), 0);
  const addable = s.skipped.filter((k) => k.addable).length;
  return (
    <div className="space-y-4" role="status">
      {many && <h3 className="truncate text-sm font-semibold" title={item.fileName}>{item.fileName}</h3>}
      <p className="text-sm font-medium">
        {s.kind === "conversions"
          ? `Imported ${s.conversions.toLocaleString("en-US")} ${plat} conversions across ${s.days.toLocaleString("en-US")} ad-${s.period === "daily" ? "days" : `${s.period} periods`}.`
          : `Imported ${s.days.toLocaleString("en-US")} ${s.period === "daily" ? "days" : `${s.period} ad-periods`} of ${plat} performance: ${fmtMoney(s.spend)} spend, ${fmtCompact(s.impressions)} impressions.`}
      </p>
      <ul className="list-disc space-y-2 pl-4 text-sm text-muted">
        <li>{s.matched.toLocaleString("en-US")} ads matched to ads already in Ad Studio</li>
        {(s.aiMatched ?? 0) > 0 && <li>{s.aiMatched!.toLocaleString("en-US")} of those were matched by AI from their names. The links are saved, so the next file matches without it.</li>}
        {s.created > 0 && <li>{s.created.toLocaleString("en-US")} new ads added{s.createdNames.length ? ` (e.g. ${s.createdNames[0]})` : ""}</li>}
        {s.updatedDays > 0 && <li>{s.updatedDays.toLocaleString("en-US")} days already had numbers and were updated{asOf ? ` from the report generated ${asOf}` : ""}</li>}
        {s.keptDays > 0 && <li>{s.keptDays.toLocaleString("en-US")} days kept as stored, because they came from a newer report</li>}
        {s.period !== "daily" && (
          <li>
            <Tip label="Upload a daily report for best results"><span className="inline-flex items-center gap-2 font-medium text-ink"><Info className="size-4" aria-hidden /> {s.period[0].toUpperCase() + s.period.slice(1)} data detected</span></Tip>
            . Daily exports power the trend charts, fatigue checks and day-level scoring; {s.period} totals are stored separately, shown under Performance → By period, and don&apos;t feed those.
          </li>
        )}
        {notes.map((n) => <li key={n}>{n}</li>)}
      </ul>
      {s.skippedTotal > 0 && (
        <div className="rounded-tight border border-warn-line bg-warn-bg p-4 text-sm text-warn-fg">
          <p className="flex items-start gap-2 font-medium"><TriangleAlert className="mt-0 size-4 shrink-0" aria-hidden /> {s.skippedTotal.toLocaleString("en-US")} ads in this file weren&apos;t placed{totalImpr > 0 && s.kind === "performance" ? `, ${Math.round((lostImpr / totalImpr) * 100)}% of its impressions` : ""}.</p>
          <p className="mt-2 text-xs">Their numbers were not imported yet. {addable > 0 ? `${addable.toLocaleString("en-US")} can be added to Ad Studio from their names.` : "Their names don't carry enough to add them automatically."}</p>
          <p className="mt-2 text-xs">A few misses are normal. Go ahead and match the rest by hand: they&apos;re waiting in <Link href="/unmatched" className="font-medium underline">Unmatched ads</Link> in the sidebar. Pick the Ad Studio ad for each and its numbers come in right away. If the ad isn&apos;t in Ad Studio yet, reload the DAM first.</p>
          <ul className="mt-4 max-h-48 space-y-2 overflow-auto text-xs">
            {s.skipped.slice(0, 100).map((k) => (
              <li key={k.name}><span className="font-medium">{k.name}</span>{k.impressions ? ` · ${fmtCompact(k.impressions)} impressions` : ""}: {k.reason}</li>
            ))}
          </ul>
          <div className="mt-4 flex flex-wrap gap-2">
            {addable > 0 && <button type="button" onClick={onAdd} className="btn btn-sm btn-primary"><Plus aria-hidden /> Add {addable.toLocaleString("en-US")} ads and import their numbers</button>}
            <button type="button" onClick={() => downloadGap(item)} className="btn btn-sm btn-secondary"><Download aria-hidden /> Download the full list</button>
          </div>
        </div>
      )}
      {last && (
        <div className="flex gap-2">
          <Link href="/gallery" className="btn btn-md btn-primary" onClick={onClose}>View ads</Link>
          <button type="button" onClick={onClose} className="btn btn-md btn-secondary">Done</button>
        </div>
      )}
    </div>
  );
}

export function UploadPerformance(props: React.ComponentProps<typeof UploadPerformanceInner>) {
  return useCanEdit() ? <UploadPerformanceInner {...props} /> : null;
}
