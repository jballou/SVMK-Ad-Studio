"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { ScanSearch } from "lucide-react";
import { useCanEdit } from "@/components/auth/me";
import { LogoLoader } from "@/components/ui/logo-loader";
import { detectFileTypesAction, indexAdTextAction } from "@/app/actions";
import { fmtInt } from "@/lib/format";

/** Runs one server call, trying again twice if it throws (a dropped connection, or a deploy landing mid-run). */
async function retry<T>(fn: () => Promise<T>): Promise<T> {
  for (let n = 0; ; n += 1) {
    try { return await fn(); } catch (e) { if (n >= 2) throw e; await new Promise((r) => setTimeout(r, 1500)); }
  }
}

const when = (iso: string | null) => (iso ? new Date(iso).toLocaleString("en-US", { dateStyle: "medium", timeStyle: "short" }) : "Never");

/** Reads the words in every ad (picture text, audio and video transcripts) so search can find ads by their copy. Safe to stop and run again. */
export function IndexSearch({ total, indexed, pending, denied, lastAt }: { total: number; indexed: number; pending: number; denied: number; lastAt: string | null }) {
  const router = useRouter();
  const canEdit = useCanEdit();
  const [state, setState] = useState<{ working: boolean; text: string }>({ working: false, text: "" });

  const run = async () => {
    setState({ working: true, text: "Starting…" });
    let read = 0, issue = "", sample = "";
    const readWords = async (first: boolean) => {
      let failed = 0;
      for (let i = 0; i < 1500 && failed < 3; i += 1) {
        const r = await retry(() => indexAdTextAction(first && i === 0));
        read += r.done;
        if (r.sample) sample = r.sample;
        issue = r.error ?? "";
        if (!r.ok || (!r.done && r.remaining)) failed += 1; else failed = 0;
        if (!r.ok || !r.remaining) break;
        setState({ working: true, text: `Reading the words in each ad (${fmtInt(r.remaining)} to go, ${fmtInt(read)} read${sample ? `, latest: “${sample}”` : ""}${issue ? `, trouble: ${issue}` : ""})…` });
      }
    };
    try {
      await readWords(true);
      if (issue) { setState({ working: false, text: `Stopped: ${issue}` }); router.refresh(); return; }
      for (let i = 0; i < 400; i += 1) {
        setState({ working: true, text: "Checking each linked file's type in Drive…" });
        const r = await retry(() => detectFileTypesAction());
        if (!r.ok || !r.checked || !r.remaining) break;
        setState({ working: true, text: `Checking each linked file's type in Drive (${fmtInt(r.remaining)} to go)…` });
      }
      await readWords(false);
      setState({ working: false, text: issue ? `Stopped: ${issue}` : `Done. ${fmtInt(read)} read this time.` });
    } catch (e) {
      const why = e instanceof Error && e.message ? ` (${e.message.slice(0, 80)})` : "";
      setState({ working: false, text: `Something went wrong${why}. Running it again picks up where it stopped.` });
    }
    router.refresh();
  };

  const pct = total ? Math.round((indexed / total) * 100) : 0;
  return (
    <div className="space-y-4">
      <dl className="grid gap-4 sm:grid-cols-4">
        <div><dt className="text-xs text-muted">Last successful index</dt><dd className="text-sm font-semibold text-ink">{when(lastAt)}</dd></div>
        <div><dt className="text-xs text-muted">Indexed</dt><dd className="text-sm font-semibold tabular-nums text-ink">{fmtInt(indexed)} <span className="font-normal text-muted">of {fmtInt(total)} ads · {pct}%</span></dd></div>
        <div><dt className="text-xs text-muted">Not indexed yet</dt><dd className="text-sm font-semibold tabular-nums text-ink">{fmtInt(pending)}</dd></div>
        <div><dt className="text-xs text-muted">Can&apos;t be opened</dt><dd className="text-sm font-semibold tabular-nums text-ink">{fmtInt(denied)}</dd></div>
      </dl>
      {canEdit && (
        <div className="flex flex-wrap items-center gap-4">
          <button type="button" onClick={run} disabled={state.working} className="btn btn-sm btn-secondary">{state.working ? <LogoLoader height={16} label="" /> : <ScanSearch className="size-3.5" aria-hidden />} {pending || !lastAt ? "Index now" : "Index again"}</button>
          {state.text && <span className="min-w-0 text-sm text-muted" role="status">{state.text}</span>}
        </div>
      )}
    </div>
  );
}
