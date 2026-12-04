"use client";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { LoaderCircle, Trash2, X } from "lucide-react";
import { deleteImportAction, previewImportDeleteAction } from "@/app/actions";
import { fmtInt } from "@/lib/format";

export interface UploadRow { id: number; uploaded: string; label: string; file: string; reportDate: string; days: number; updated: number; kept: number }
type Preview = { adDays: number; entries: number } | null;

/** The upload log, with a delete on each row that removes the numbers that upload put in place (after a confirmation). */
export function RecentUploads({ rows }: { rows: UploadRow[] }) {
  const router = useRouter();
  const dialog = useRef<HTMLDialogElement>(null);
  const [target, setTarget] = useState<UploadRow | null>(null);
  const [preview, setPreview] = useState<Preview | "loading">("loading");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const ask = async (row: UploadRow) => {
    setTarget(row); setPreview("loading"); setError(""); dialog.current?.showModal();
    try { setPreview(await previewImportDeleteAction(row.id)); } catch { setPreview(null); setError("Couldn't check what this upload wrote."); }
  };
  const close = () => dialog.current?.close();
  const confirm = async () => {
    if (!target) return;
    setBusy(true); setError("");
    try { await deleteImportAction(target.id); close(); router.refresh(); } catch { setError("The delete failed. Nothing was removed; try again."); }
    setBusy(false);
  };
  const count = preview && preview !== "loading" ? preview : null;

  return (
    <>
      <table className="w-full text-left text-xs">
        <thead className="text-muted"><tr><th className="py-2 pr-4 font-medium">Uploaded</th><th className="py-2 pr-4 font-medium">File</th><th className="py-2 pr-4 font-medium">Report date</th><th className="py-2 pr-4 text-right font-medium">Days written</th><th className="py-2 pr-4 text-right font-medium">Updated</th><th className="py-2 pr-4 text-right font-medium">Kept (newer)</th><th className="py-2"><span className="sr-only">Delete</span></th></tr></thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.id} className="border-t border-line">
              <td className="py-2 pr-4 whitespace-nowrap">{r.uploaded}</td>
              <td className="max-w-64 truncate py-2 pr-4" title={r.file}>{r.label}</td>
              <td className="py-2 pr-4 whitespace-nowrap">{r.reportDate}</td>
              <td className="py-2 pr-4 text-right tabular-nums">{fmtInt(r.days)}</td>
              <td className="py-2 pr-4 text-right tabular-nums">{fmtInt(r.updated)}</td>
              <td className="py-2 pr-4 text-right tabular-nums">{fmtInt(r.kept)}</td>
              <td className="py-0 text-right"><button type="button" onClick={() => void ask(r)} aria-label={`Delete the data from ${r.label}`} className="btn btn-sm btn-ghost text-bad-fg"><Trash2 aria-hidden className="size-3.5" /></button></td>
            </tr>
          ))}
        </tbody>
      </table>

      <dialog ref={dialog} aria-labelledby="del-title" className="m-auto w-[min(32rem,calc(100%-2rem))] rounded-loose border border-brand-neutral-200 bg-card p-0 text-ink backdrop:bg-black/40">
        <div className="flex items-center justify-between border-b border-brand-neutral-200 p-4">
          <h2 id="del-title" className="text-lg font-semibold">Delete this upload&apos;s data?</h2>
          <button type="button" onClick={close} aria-label="Close" className="btn btn-sm btn-ghost"><X aria-hidden /></button>
        </div>
        <div className="space-y-4 p-6 text-sm">
          {target && <p className="font-medium">{target.label}</p>}
          {preview === "loading" ? (
            <p className="flex items-center gap-2 text-muted" role="status"><LoaderCircle className="size-4 animate-spin" aria-hidden /> Checking what it wrote…</p>
          ) : count ? (
            <ul className="list-disc space-y-2 pl-4 text-muted">
              <li>{count.adDays === 0 ? "No numbers are left from this upload (a newer report replaced them)." : `${fmtInt(count.adDays)} ad-days of numbers are removed from Ad Studio.`}</li>
              <li>{count.entries > 1 ? `${count.entries} upload entries for the same report are removed from this list.` : "This entry is removed from this list."}</li>
              <li>Numbers from other uploads stay, and ads this upload added stay.</li>
              <li className="font-medium text-ink">This can&apos;t be undone. Upload the file again to restore it.</li>
            </ul>
          ) : null}
          {error && <p role="alert" className="text-bad-fg">{error}</p>}
          <div className="flex gap-2">
            <button type="button" onClick={() => void confirm()} disabled={busy || preview === "loading" || !count} className="btn btn-md btn-danger">{busy ? <LoaderCircle className="animate-spin" aria-hidden /> : <Trash2 aria-hidden />} Delete data</button>
            <button type="button" onClick={close} className="btn btn-md btn-secondary">Cancel</button>
          </div>
        </div>
      </dialog>
    </>
  );
}
