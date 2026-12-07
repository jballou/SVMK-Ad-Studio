"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { HardDrive, LoaderCircle } from "lucide-react";
import { dismissUnmatchedAction, driveFilesForUnmatchedAction, matchUnmatchedAction, matchUnmatchedToDriveAction } from "@/app/actions";
import { PlatformLogo } from "@/components/ads/PlatformLogo";
import { useCanEdit } from "@/components/auth/me";
import { refreshUnmatched } from "@/components/shell/unmatched";
import { fmtCompact, fmtMoney } from "@/lib/format";
import { platformLabel } from "@/lib/specs/platforms";
import type { DriveChoice, UnmatchedAd } from "@/lib/db/unmatched";

function Item({ item, ads }: { item: UnmatchedAd; ads: string[] }) {
  const router = useRouter();
  const canEdit = useCanEdit();
  const [pending, start] = useTransition();
  const [pick, setPick] = useState("");
  const [error, setError] = useState("");
  const [drive, setDrive] = useState<{ query: string; files: DriveChoice[] } | null>(null);
  const [query, setQuery] = useState("");
  const listId = `ads-${item.platform}`;
  const done = () => { refreshUnmatched(); router.refresh(); };
  const match = (name: string) => start(async () => {
    setError("");
    const r = await matchUnmatchedAction(item.id, name);
    if (r.ok) done(); else setError(r.error);
  });
  const search = () => start(async () => {
    setError("");
    const r = await driveFilesForUnmatchedAction(item.id, query);
    if (r.ok) { setDrive({ query: r.query, files: r.files }); setQuery(r.query); } else setError(r.error);
  });
  const pickFile = (fileId: string) => start(async () => {
    setError("");
    const r = await matchUnmatchedToDriveAction(item.id, fileId);
    if (r.ok) done(); else setError(r.error);
  });
  const dismiss = () => start(async () => { await dismissUnmatchedAction(item.id); done(); });
  return (
    <li className="card space-y-4 p-4">
      <div className="flex flex-wrap items-start gap-4">
        <span className="mt-0 flex items-center gap-2 text-sm font-medium text-ink"><PlatformLogo platform={item.platform} />{platformLabel(item.platform)}</span>
        <div className="min-w-0 flex-1">
          <p className="break-words text-sm font-semibold text-ink">{item.name}</p>
          <p className="text-xs text-muted">{item.kind === "conversions" ? "Conversions" : `${fmtCompact(item.impressions)} impressions · ${fmtMoney(item.spend)}`} · {item.days} {item.period === "daily" ? "days" : `${item.period} rows`}{item.fileName ? ` · ${item.fileName}` : ""}</p>
          <p className="text-xs text-muted">{item.reason}</p>
        </div>
      </div>
      {canEdit && (
        <div className="space-y-2">
          {item.suggestions.length > 0 && (
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-xs font-medium text-brand-neutral-650">Likely:</span>
              {item.suggestions.map((s) => <button key={s} type="button" disabled={pending} onClick={() => match(s)} className="btn btn-sm btn-secondary">{s}</button>)}
            </div>
          )}
          <div className="flex flex-wrap items-center gap-2">
            <label className="sr-only" htmlFor={`pick-${item.id}`}>Ad Studio ad</label>
            <input id={`pick-${item.id}`} list={listId} value={pick} onChange={(e) => setPick(e.target.value)} placeholder="Search Ad Studio ads…" className="h-8 w-80 max-w-full rounded-tight border border-control bg-card px-2 text-sm" />
            <button type="button" disabled={pending || !ads.includes(pick)} onClick={() => match(pick)} className="btn btn-sm btn-primary">{pending ? <LoaderCircle className="size-3.5 animate-spin" aria-hidden /> : null} Match</button>
            <button type="button" disabled={pending} onClick={search} className="btn btn-sm btn-secondary"><HardDrive className="size-3.5" aria-hidden /> Find in Drive</button>
            <button type="button" disabled={pending} onClick={dismiss} className="btn btn-sm btn-ghost">Dismiss</button>
          </div>
          {drive && (
            <div className="space-y-2 rounded-tight border border-line p-4">
              <p className="text-xs text-muted">Pick the Drive file for this ad. Ad Studio makes the ad from the file (its concept, month and size come from the file name) and brings the numbers in. The file becomes the ad&apos;s picture.</p>
              <div className="flex flex-wrap items-center gap-2">
                <label className="sr-only" htmlFor={`drive-${item.id}`}>Search Drive</label>
                <input id={`drive-${item.id}`} value={query} onChange={(e) => setQuery(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") search(); }} className="h-8 w-64 max-w-full rounded-tight border border-control bg-card px-2 text-sm" />
                <button type="button" disabled={pending} onClick={search} className="btn btn-sm btn-secondary">Search</button>
              </div>
              {drive.files.length === 0 ? <p className="text-xs text-muted">No image or video files in Drive match &ldquo;{drive.query}&rdquo;. Try another word from the concept name.</p> : (
                <ul className="max-h-64 divide-y divide-line overflow-auto text-xs">
                  {drive.files.map((f) => (
                    <li key={f.id} className="flex items-center gap-4 py-2">
                      <span className="min-w-0 flex-1 break-words text-ink">{f.name}</span>
                      <span className="shrink-0 tabular-nums text-muted">{f.width && f.height ? `${f.width}×${f.height}` : ""}{f.seconds ? ` · ${f.seconds}s` : ""}</span>
                      <button type="button" disabled={pending} onClick={() => pickFile(f.id)} className="btn btn-sm btn-primary shrink-0">Use this file</button>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )}
          {error && <p role="alert" className="text-xs text-brand-red-500">{error}</p>}
        </div>
      )}
    </li>
  );
}

/** Report ads that couldn't be placed, each with likely Ad Studio ads and a search to pick one by hand. */
export function UnmatchedList({ items, adsByPlatform }: { items: UnmatchedAd[]; adsByPlatform: Record<string, string[]> }) {
  return (
    <>
      {Object.entries(adsByPlatform).map(([p, names]) => <datalist key={p} id={`ads-${p}`}>{names.map((n) => <option key={n} value={n} />)}</datalist>)}
      <ul className="space-y-4">{items.map((i) => <Item key={i.id} item={i} ads={adsByPlatform[i.platform] ?? []} />)}</ul>
    </>
  );
}
