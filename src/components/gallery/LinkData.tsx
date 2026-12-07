"use client";

import { useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ChartNoAxesColumn, LoaderCircle, X } from "lucide-react";
import { matchUnmatchedAction, unmatchedForAdAction } from "@/app/actions";
import { refreshUnmatched } from "@/components/shell/unmatched";
import { fmtCompact, fmtMoney } from "@/lib/format";
import type { UnmatchedChoice } from "@/lib/db/unmatched";

/**
 * "Data missing" with a way out: lists the report ads Ad Studio couldn't place on this ad's platform, the likely ones first,
 * and links the one the user picks to this ad so its numbers come in. The reverse of the Unmatched ads page.
 */
export function LinkData({ adName }: { adName: string }) {
  const router = useRouter();
  const dialog = useRef<HTMLDialogElement>(null);
  const [choices, setChoices] = useState<UnmatchedChoice[] | null>(null);
  const [picked, setPicked] = useState<number | null>(null);
  const [q, setQ] = useState("");
  const [state, setState] = useState<"idle" | "saving">("idle");
  const [error, setError] = useState("");

  const open = () => {
    dialog.current?.showModal();
    if (!choices) void unmatchedForAdAction(adName).then(setChoices).catch(() => setChoices([]));
  };
  const close = () => dialog.current?.close();
  const link = async () => {
    if (picked === null) return;
    setState("saving"); setError("");
    const r = await matchUnmatchedAction(picked, adName).catch(() => ({ ok: false as const, error: "Couldn't link that. Try again." }));
    setState("idle");
    if (!r.ok) return setError(r.error);
    refreshUnmatched();
    close();
    router.refresh();
  };
  const shown = (choices ?? []).filter((c) => !q.trim() || c.name.toLowerCase().includes(q.trim().toLowerCase()));

  return (
    <>
      <button type="button" onClick={open} className="btn btn-sm btn-secondary shrink-0"><ChartNoAxesColumn aria-hidden className="size-4" />Link data</button>
      <dialog ref={dialog} aria-labelledby={`link-data-${adName}`} className="m-auto w-[min(40rem,calc(100%-2rem))] rounded-loose border border-brand-neutral-200 bg-card p-0 text-ink backdrop:bg-black/40">
        <div className="flex items-center justify-between border-b border-brand-neutral-200 p-4">
          <h2 id={`link-data-${adName}`} className="text-base font-semibold">Link performance data</h2>
          <button type="button" onClick={close} aria-label="Close" className="btn btn-sm btn-ghost"><X aria-hidden className="size-4" /></button>
        </div>
        <div className="space-y-4 p-4">
          <p className="text-sm text-brand-neutral-650">Pick the ad in your uploaded reports that is <span className="break-all font-medium text-ink">{adName}</span>. Its numbers come in right away, and later reports match it by themselves.</p>
          {choices === null ? <p className="flex items-center gap-2 text-sm text-brand-neutral-650"><LoaderCircle aria-hidden className="size-4 animate-spin" /> Looking…</p> : choices.length === 0 ? (
            <div className="space-y-2 rounded-tight border border-brand-neutral-200 bg-brand-neutral-100 p-4 text-sm">
              <p className="font-medium">No unplaced report ads on this platform.</p>
              <p className="text-brand-neutral-650">Upload the performance report that covers this ad. Anything Ad Studio can&apos;t place is kept in <Link href="/unmatched" className="underline">Unmatched ads</Link>, where you can match it to this ad.</p>
              <p><Link href="/settings" className="underline">Upload performance</Link></p>
            </div>
          ) : (
            <>
              <label className="block text-xs font-medium text-brand-neutral-650">Search the report ads
                <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Part of the name" className="mt-0 block h-8 w-full rounded-tight border border-brand-neutral-300 bg-white px-2 text-sm font-normal text-ink" />
              </label>
              {shown.length === 0 ? <p className="text-sm text-brand-neutral-650">Nothing matches &ldquo;{q}&rdquo;.</p> : (
                <ul className="max-h-80 divide-y divide-brand-neutral-200 overflow-auto rounded-tight border border-brand-neutral-200">
                  {shown.map((c) => (
                    <li key={c.id}>
                      <label className="flex cursor-pointer items-start gap-4 p-4 hover:bg-brand-neutral-100">
                        <input type="radio" name="link-data" checked={picked === c.id} onChange={() => setPicked(c.id)} className="mt-0 shrink-0" />
                        <span className="min-w-0 flex-1">
                          <span className="block break-all text-sm font-medium">{c.name}</span>
                          <span className="block text-xs text-brand-neutral-650">{c.kind === "performance" ? `${fmtCompact(c.impressions)} impressions · ${fmtMoney(c.spend)} · ` : ""}{c.days} {c.period === "daily" ? "days" : "periods"}{c.likely ? " · looks like this ad" : ""}</span>
                        </span>
                      </label>
                    </li>
                  ))}
                </ul>
              )}
            </>
          )}
          {error && <p role="alert" className="text-sm text-brand-red-500">{error}</p>}
        </div>
        <div className="flex justify-end gap-2 border-t border-brand-neutral-200 p-4">
          <button type="button" onClick={close} className="btn btn-sm btn-ghost">Not now</button>
          <button type="button" onClick={link} disabled={picked === null || state === "saving"} className="btn btn-sm btn-primary">{state === "saving" ? "Linking…" : "Link this data"}</button>
        </div>
      </dialog>
    </>
  );
}
