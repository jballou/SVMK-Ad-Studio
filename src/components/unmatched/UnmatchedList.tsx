"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { LoaderCircle } from "lucide-react";
import { dismissUnmatchedAction, matchUnmatchedAction } from "@/app/actions";
import { PlatformLogo } from "@/components/ads/PlatformLogo";
import { useCanEdit } from "@/components/auth/me";
import { refreshUnmatched } from "@/components/shell/unmatched";
import { fmtCompact, fmtMoney } from "@/lib/format";
import { platformLabel } from "@/lib/specs/platforms";
import type { UnmatchedAd } from "@/lib/db/unmatched";

function Item({ item, ads }: { item: UnmatchedAd; ads: string[] }) {
  const router = useRouter();
  const canEdit = useCanEdit();
  const [pending, start] = useTransition();
  const [pick, setPick] = useState("");
  const [error, setError] = useState("");
  const listId = `ads-${item.platform}`;
  const done = () => { refreshUnmatched(); router.refresh(); };
  const match = (name: string) => start(async () => {
    setError("");
    const r = await matchUnmatchedAction(item.id, name);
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
            <button type="button" disabled={pending} onClick={dismiss} className="btn btn-sm btn-ghost">Dismiss</button>
          </div>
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
