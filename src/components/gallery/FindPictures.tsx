"use client";
import { useCanEdit } from "@/components/auth/me";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { RefreshCw } from "lucide-react";
import { LogoLoader } from "@/components/ui/logo-loader";
import { detectFileTypesAction, findDrivePicturesAction, indexAdTextAction, syncDamSheetAction } from "@/app/actions";

/** Runs one server call, trying again twice if it throws (a dropped connection, or a deploy landing mid-run). */
async function retry<T>(fn: () => Promise<T>): Promise<T> {
  for (let n = 0; ; n += 1) {
    try { return await fn(); } catch (e) { if (n >= 2) throw e; await new Promise((r) => setTimeout(r, 1500)); }
  }
}

/** Re-reads the DAM sheet (ads, file links, Campaign Index), then looks in Drive for any creative still without a picture. Safe to repeat. */
function ReloadInner() {
  const router = useRouter();
  const [state, setState] = useState<{ working: boolean; text: string }>({ working: false, text: "" });
  const run = async () => {
    setState({ working: true, text: "Reading the DAM sheet…" });
    try {
      const sheet = await retry(() => syncDamSheetAction());
      if (!sheet.ok) return setState({ working: false, text: sheet.error });
      let after = 0, found = 0;
      for (let i = 0; i < 200; i += 1) {
        setState({ working: true, text: `Sheet read (${sheet.created + sheet.updated} ads). Looking in Drive for the rest…` });
        const r = await retry(() => findDrivePicturesAction(after));
        if (!r.ok) break;
        found += r.found; after = r.nextAfter;
        if (r.done) break;
      }
      /** Reads the words in the ads, showing what it found (or why it can't) so a broken reader is visible. */
      let read = 0, issue = "", sample = "", denied = 0;
      const readWords = async (first: boolean) => {
        let failed = 0, waits = 0, stuckWaits = 0, readAtWait = -1;
        for (let i = 0; i < 1500 && failed < 3; i += 1) {
          const r = await retry(() => indexAdTextAction(first && i === 0));
          if (r.quota && waits < 30) {
            // Google's limit: wait a minute for it to reset, then carry on. Doesn't count as a failure.
            waits += 1;
            // Waiting only helps a per-minute limit. If nothing was read across 3 waits, the limit is daily or the project has no quota: stop and say so.
            stuckWaits = read === readAtWait ? stuckWaits + 1 : 0;
            readAtWait = read;
            if (stuckWaits >= 3) { issue = r.error ?? "Google's usage limit"; return; }
            for (let s = 60; s > 0; s -= 1) {
              setState({ working: true, text: `Google's usage limit was reached. Waiting ${s}s, then carrying on (${r.remaining} to go, ${read} read). Google said: ${r.error ?? "quota reached"}` });
              await new Promise((res) => setTimeout(res, 1000));
            }
            continue;
          }
          read += r.done;
          denied += (r as { denied?: number }).denied ?? 0;
          if (r.sample) sample = r.sample;
          issue = r.error ?? "";
          if (!r.ok || (!r.done && r.remaining)) failed += 1; else failed = 0;
          if (!r.ok || !r.remaining) break;
          setState({ working: true, text: `Reading the words in each ad (${r.remaining} to go, ${read} read${sample ? `, latest: “${sample}”` : ""}${issue ? `, trouble: ${issue}` : ""})…` });
        }
      };
      await readWords(true);
      if (issue) return setState({ working: false, text: `Couldn't read the words in the ads: ${issue}` });
      for (let i = 0; i < 400; i += 1) {
        setState({ working: true, text: "Checking each linked file's type in Drive…" });
        const r = await retry(() => detectFileTypesAction());
        if (!r.ok || !r.checked || !r.remaining) break;
        setState({ working: true, text: `Checking each linked file's type in Drive (${r.remaining} to go)…` });
      }
      await readWords(false);
      setState({ working: false, text: `${sheet.created} ads added, ${sheet.updated} updated, ${sheet.pictures} with a file link, ${sheet.copyRows} copy lines${found ? `, ${found} more found in Drive` : ""}${denied ? `. ${denied} file${denied === 1 ? "" : "s"} the service account can't open were skipped; share them with it (Viewer is enough) and Reload again` : ""}.` });
      router.refresh();
    } catch (e) {
      const why = e instanceof Error && e.message ? ` (${e.message.slice(0, 80)})` : "";
      setState({ working: false, text: `Something went wrong${why}. Running it again is safe.` });
    }
  };
  return (
    <div className="flex items-center gap-4">
      {state.text && <span className="text-sm text-muted" role="status">{state.text}</span>}
      <button type="button" onClick={run} disabled={state.working} className="btn btn-sm btn-ghost">{state.working ? <LogoLoader height={16} label="" /> : <RefreshCw className="size-3.5" aria-hidden />} Reload</button>
    </div>
  );
}

export function Reload() {
  return useCanEdit() ? <ReloadInner /> : null;
}
