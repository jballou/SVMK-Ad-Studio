"use client";

import Link from "next/link";
import { useEffect, useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Check, ImageOff, LoaderCircle, Search, TrendingDown, Undo2, X } from "lucide-react";
import { dismissUnmatchedAction, driveFilesForUnmatchedAction, matchUnmatchedAction, restoreUnmatchedAction, matchUnmatchedToDriveAction, matchUnmatchedToDriveLinkAction } from "@/app/actions";
import { DriveIcon } from "@/components/ads/DriveIcon";
import { PlatformLogo } from "@/components/ads/PlatformLogo";
import { selectCls } from "@/components/gallery/AdFilters";
import { LinkData } from "@/components/gallery/LinkData";
import { MapToDam } from "@/components/gallery/MapToDam";
import { EmptyState } from "@/components/ui/primitives";
import { useCanEdit } from "@/components/auth/me";
import { refreshUnmatched } from "@/components/shell/unmatched";
import { fmtCompact, fmtMoney } from "@/lib/format";
import { platformLabel } from "@/lib/specs/platforms";
import type { AdIssue, DriveChoice, QueueItem, UnmatchedAd } from "@/lib/db/unmatched";

/** The importer's reason, in words for the person matching. */
function plain(reason: string): string {
  if (/isn't a .* ad in Ad Studio yet/i.test(reason)) return "Not in Ad Studio yet. Find its file in Google Drive to add it, or reload the DAM.";
  if (/^Name isn't/i.test(reason)) return "The name has no concept and month, so Ad Studio can't tell which creative it is.";
  return reason;
}

const control = "h-8 min-w-0 rounded-tight border border-control bg-card px-4 text-sm placeholder:text-muted";

function Item({ item, ads, onDismissed }: { item: UnmatchedAd; ads: string[]; onDismissed: (i: UnmatchedAd) => void }) {
  const router = useRouter();
  const canEdit = useCanEdit();
  const [pending, start] = useTransition();
  const [mode, setMode] = useState<"ad" | "drive">("ad");
  const [pick, setPick] = useState("");
  const [link, setLink] = useState("");
  const [query, setQuery] = useState("");
  const [files, setFiles] = useState<{ query: string; list: DriveChoice[] } | null>(null);
  const [error, setError] = useState("");
  const listId = `ads-${item.platform}`;
  const done = () => { refreshUnmatched(); router.refresh(); };
  const run = (job: () => Promise<{ ok: boolean; error?: string }>) => start(async () => { setError(""); const r = await job(); if (r.ok) done(); else setError(r.error ?? "That didn't work."); });
  const matchAd = (name: string) => run(() => matchUnmatchedAction(item.id, name));
  const search = () => start(async () => {
    setError("");
    const r = await driveFilesForUnmatchedAction(item.id, query);
    if (r.ok) { setFiles({ query: r.query, list: r.files }); setQuery(r.query); } else setError(r.error);
  });
  const known = ads.includes(pick);

  return (
    <li className="card overflow-hidden">
      <div className="flex flex-wrap items-start gap-4 p-4 sm:flex-nowrap">
        <span className="grid size-8 shrink-0 place-items-center rounded-tight bg-n-150" title={platformLabel(item.platform)}><PlatformLogo platform={item.platform} /></span>
        <div className="min-w-0 flex-1 basis-80">
          <Flag type="asset" />
          <p className="mt-2 break-words text-sm font-semibold text-ink" title={item.fileName ? `From ${item.fileName}` : undefined}>{item.name}</p>
          <p className="mt-2 text-sm text-muted">{plain(item.reason)}</p>
        </div>
        <dl className="flex shrink-0 items-start gap-6 border-l border-line pl-6 text-right max-sm:hidden">
          {item.kind === "performance" && <div><dt className="text-xs text-muted">Impressions</dt><dd className="text-sm font-semibold tabular-nums text-ink">{fmtCompact(item.impressions)}</dd></div>}
          {item.kind === "performance" && <div><dt className="text-xs text-muted">Spend</dt><dd className="text-sm font-semibold tabular-nums text-ink">{fmtMoney(item.spend)}</dd></div>}
          <div><dt className="text-xs text-muted">{item.period === "daily" ? "Days" : "Periods"}</dt><dd className="text-sm font-semibold tabular-nums text-ink">{item.days}</dd></div>
        </dl>
        {canEdit && <button type="button" disabled={pending} onClick={() => { onDismissed(item); run(async () => { await dismissUnmatchedAction(item.id); return { ok: true }; }); }} aria-label={`Dismiss ${item.name}`} title="Dismiss. Its numbers stay out. Undo it right after, or find it under Settings → Ignored ads." className="btn btn-ghost btn-icon shrink-0 text-muted"><X className="size-4" aria-hidden /></button>}
      </div>

      {canEdit && (
        <div className="space-y-4 border-t border-line bg-n-50 p-4">
          <div className="flex flex-wrap items-center gap-4">
            <p className="text-sm font-medium text-ink">Fix it by matching to</p>
          <div role="group" aria-label="Match with" className="seg">
            <button type="button" aria-pressed={mode === "ad"} onClick={() => setMode("ad")} className="seg-item">Ad Studio ad</button>
            <button type="button" aria-pressed={mode === "drive"} onClick={() => setMode("drive")} className="seg-item"><DriveIcon className="size-4" /> Google Drive</button>
          </div>
          </div>

          {mode === "ad" ? (
            <div className="space-y-4">
              {item.suggestions.length > 0 && (
                <div className="space-y-2">
                  <p className="text-xs font-medium text-brand-neutral-650">Likely matches</p>
                  <div className="flex flex-wrap gap-2">
                    {item.suggestions.map((s) => (
                      <button key={s} type="button" aria-pressed={pick === s} onClick={() => setPick(s)} className={`inline-flex h-8 items-center gap-2 rounded-round border px-4 text-xs font-medium ${pick === s ? "border-brand bg-brand text-n-50" : "border-control bg-card text-ink hover:bg-n-150"}`}>{pick === s && <Check className="size-3.5" aria-hidden />}{s}</button>
                    ))}
                  </div>
                </div>
              )}
              <div className="flex flex-wrap items-center gap-2">
                <label className="sr-only" htmlFor={`pick-${item.id}`}>Search Ad Studio ads</label>
                <input id={`pick-${item.id}`} list={listId} value={pick} onChange={(e) => setPick(e.target.value)} placeholder="Search all Ad Studio ads…" className={`${control} w-96 max-w-full flex-1`} />
                <button type="button" disabled={pending || !known} onClick={() => matchAd(pick)} className="btn btn-sm btn-primary">{pending && <LoaderCircle className="size-3.5 animate-spin" aria-hidden />} Match</button>
              </div>
            </div>
          ) : (
            <div className="space-y-4">
              <div className="space-y-2">
                <label htmlFor={`link-${item.id}`} className="text-xs font-medium text-brand-neutral-650">Have the Drive link? Paste it</label>
                <div className="flex flex-wrap items-center gap-2">
                  <input id={`link-${item.id}`} value={link} onChange={(e) => setLink(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter" && link.trim()) run(() => matchUnmatchedToDriveLinkAction(item.id, link)); }} placeholder="https://drive.google.com/file/d/…" className={`${control} w-96 max-w-full`} />
                  <button type="button" disabled={pending || !link.trim()} onClick={() => run(() => matchUnmatchedToDriveLinkAction(item.id, link))} className="btn btn-sm btn-primary">{pending && <LoaderCircle className="size-3.5 animate-spin" aria-hidden />} Use link</button>
                </div>
              </div>
              <div className="space-y-2">
                <label htmlFor={`drive-${item.id}`} className="text-xs font-medium text-brand-neutral-650">Or look for the file</label>
                <div className="flex flex-wrap items-center gap-2">
                  <input id={`drive-${item.id}`} value={query} onChange={(e) => setQuery(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") search(); }} placeholder="Part of the concept name" className={`${control} w-96 max-w-full`} />
                  <button type="button" disabled={pending} onClick={search} className="btn btn-sm btn-secondary">Search Drive</button>
                </div>
                {files && (files.list.length === 0 ? <p className="text-xs text-muted">No image or video files match &ldquo;{files.query}&rdquo;. Try another word from the concept name.</p> : (
                  <ul className="max-h-64 divide-y divide-line overflow-auto rounded-tight border border-line bg-card text-xs">
                    {files.list.map((f) => (
                      <li key={f.id} className="flex items-center gap-4 p-2">
                        <span className="min-w-0 flex-1 break-words text-ink">{f.name}</span>
                        <span className="shrink-0 tabular-nums text-muted">{f.width && f.height ? `${f.width}×${f.height}` : ""}{f.seconds ? ` · ${f.seconds}s` : ""}</span>
                        <button type="button" disabled={pending} onClick={() => run(() => matchUnmatchedToDriveAction(item.id, f.id))} className="btn btn-sm btn-secondary shrink-0">Use this file</button>
                      </li>
                    ))}
                  </ul>
                ))}
              </div>
              <p className="text-xs text-muted">Ad Studio makes the ad from the file (concept, month and dimensions come from its name), uses the file as its picture, and brings the numbers in.</p>
            </div>
          )}
          {error && <p role="alert" className="text-xs text-brand-red-500">{error}</p>}
        </div>
      )}
    </li>
  );
}

const FLAGS = { asset: { Icon: ImageOff, label: "Missing asset" }, data: { Icon: TrendingDown, label: "Missing data" } } as const;

/** Which kind of problem a card is about. */
function Flag({ type }: { type: "asset" | "data" }) {
  const { Icon, label } = FLAGS[type];
  return <span className="inline-flex h-6 items-center gap-2 rounded-round bg-brand-orange-100 px-2 text-xs font-medium text-brand-orange-1000"><Icon aria-hidden className="size-3.5" />{label}</span>;
}

/** An ad that is in Ad Studio but has a gap: no DAM entry (missing asset) or no numbers (missing data). */
function AdIssueItem({ item, type, campaigns }: { item: AdIssue; type: "dam" | "nodata"; campaigns: string[] }) {
  const asset = type === "dam";
  return (
    <li className="card flex flex-wrap items-center gap-4 p-4 sm:flex-nowrap">
      <span className="grid size-8 shrink-0 place-items-center rounded-tight bg-n-150" title={platformLabel(item.platform)}><PlatformLogo platform={item.platform} /></span>
      <div className="min-w-0 flex-1 basis-80">
        <Flag type={asset ? "asset" : "data"} />
        <p className="mt-2 break-all text-sm font-semibold text-ink"><Link href={`/gallery/${encodeURIComponent(item.name)}`} className="hover:underline">{item.name}</Link></p>
        <p className="mt-2 text-sm text-muted">{asset ? `Made from an uploaded report; no DAM ad matches its name.${item.review ? " Some DAM ads look close." : ""}` : `No performance numbers, while other ${platformLabel(item.platform)} ads have some. They may be filed under another name in the report.`}{item.campaign ? ` · ${item.campaign}` : ""}</p>
      </div>
      <div className="shrink-0">{asset ? <MapToDam adName={item.name} review={false} campaigns={campaigns} campaign={item.campaign ?? ""} /> : <LinkData adName={item.name} />}</div>
    </li>
  );
}

const TYPES = [["", "All"], ["data", "Missing data"], ["asset", "Missing asset"]] as const;
const typeOf = (i: QueueItem): "asset" | "data" => (i.type === "nodata" ? "data" : "asset");
const PAGE = 25;

/** Everything that needs a hand: a search and filter bar, then one card per ad. Missing asset = no ad or DAM entry yet; missing data = no numbers. */
export function UnmatchedList({ items, adsByPlatform, campaigns, initial = {} }: { items: QueueItem[]; adsByPlatform: Record<string, string[]>; campaigns: string[]; initial?: { q?: string; type?: string; platform?: string } }) {
  const canEdit = useCanEdit();
  const [q, setQ] = useState(initial.q ?? "");
  const [type, setType] = useState<"" | "data" | "asset">(initial.type === "data" || initial.type === "asset" ? initial.type : "");
  const [platform, setPlatform] = useState(initial.platform ?? "");
  const [limit, setLimit] = useState(PAGE);
  const router = useRouter();
  const [undo, setUndo] = useState<{ id: number; name: string } | null>(null);
  useEffect(() => { if (!undo) return; const t = setTimeout(() => setUndo(null), 10_000); return () => clearTimeout(t); }, [undo]);
  const restore = async () => { if (!undo) return; const { id } = undo; setUndo(null); await restoreUnmatchedAction(id); refreshUnmatched(); router.refresh(); };
  // The view is kept in the URL, like the galleries, so reloads and bookmarks return to it.
  const qs = useMemo(() => { const p = new URLSearchParams(); if (q) p.set("q", q); if (type) p.set("type", type); if (platform) p.set("platform", platform); return p.toString(); }, [q, type, platform]);
  useEffect(() => {
    const url = `${window.location.pathname}${qs ? `?${qs}` : ""}`;
    if (url !== `${window.location.pathname}${window.location.search}`) window.history.replaceState(window.history.state, "", url);
  }, [qs]);
  const platforms = useMemo(() => [...new Set(items.map((i) => i.platform))].sort(), [items]);
  const counts = useMemo(() => ({ "": items.length, data: items.filter((i) => typeOf(i) === "data").length, asset: items.filter((i) => typeOf(i) === "asset").length }), [items]);
  const shown = useMemo(() => {
    const n = q.trim().toLowerCase();
    return items.filter((i) => (!type || typeOf(i) === type) && (!platform || i.platform === platform) && (!n || `${i.name} ${platformLabel(i.platform)} ${i.type === "report" ? i.reason : i.campaign ?? ""}`.toLowerCase().includes(n)));
  }, [items, q, type, platform]);
  const impressions = shown.reduce((a, i) => a + (i.type === "report" && i.kind === "performance" ? i.impressions : 0), 0);
  const active = !!(q || type || platform);
  const label = "text-xs font-medium text-brand-neutral-650";
  const reset = (fn: () => void) => { fn(); setLimit(PAGE); };
  return (
    <div className="space-y-4">
      {Object.entries(adsByPlatform).map(([p, names]) => <datalist key={p} id={`ads-${p}`}>{names.map((n) => <option key={n} value={n} />)}</datalist>)}
      <div className="flex flex-wrap items-end gap-4 rounded-loose border border-brand-neutral-200 bg-white p-4">
        <label className={label}>Search
          <span className="relative mt-0 block"><Search aria-hidden className="pointer-events-none absolute left-2.5 top-1/2 size-4 -translate-y-1/2 text-brand-neutral-550" /><input type="search" value={q} onChange={(e) => reset(() => setQ(e.target.value))} placeholder="Ad name or campaign" className={`${selectCls} w-64 pl-8`} /></span>
        </label>
        <div className={label}>Show
          <div role="group" aria-label="Show" className="seg mt-0 flex w-fit !h-9">
            {TYPES.map(([v, l]) => <button key={v} type="button" aria-pressed={type === v} onClick={() => reset(() => setType(v))} className="seg-item">{l} {counts[v]}</button>)}
          </div>
        </div>
        {platforms.length > 1 && <label className={label}>Platform<select value={platform} onChange={(e) => reset(() => setPlatform(e.target.value))} className={`${selectCls} mt-0 block`}><option value="">All</option>{platforms.map((p) => <option key={p} value={p}>{platformLabel(p)}</option>)}</select></label>}
        {active && <button type="button" className="btn btn-md btn-ghost" onClick={() => reset(() => { setQ(""); setType(""); setPlatform(""); })}><X aria-hidden /> Clear</button>}
      </div>
      <p className="text-sm text-brand-neutral-650" aria-live="polite">{shown.length.toLocaleString("en-US")} of {items.length.toLocaleString("en-US")} ads{impressions > 0 ? ` · ${fmtCompact(impressions)} impressions not counted yet` : ""}</p>
      {shown.length === 0 ? <EmptyState title={items.length ? "No ads match" : "Nothing to match"} body={items.length ? "Try removing a filter or a different search." : "Ads that Ad Studio can't place, or that are missing a DAM entry or their numbers, show up here."} /> : (
        <ul className="space-y-4">
          {shown.slice(0, limit).map((i) => i.type === "report" ? <Item key={`r${i.id}`} item={i} ads={adsByPlatform[i.platform] ?? []} onDismissed={(u) => setUndo({ id: u.id, name: u.name })} /> : <AdIssueItem key={`${i.type}${i.id}`} item={i} type={i.type} campaigns={campaigns} />)}
        </ul>
      )}
      {shown.length > limit && <div className="flex justify-center"><button type="button" onClick={() => setLimit((n) => n + PAGE)} className="btn btn-md btn-secondary">Show {Math.min(PAGE, shown.length - limit)} more</button></div>}
      {undo && (
        <div role="status" className="fixed bottom-6 left-1/2 z-50 flex max-w-[calc(100vw-48px)] -translate-x-1/2 items-center gap-4 rounded-loose bg-ink px-4 py-2 text-sm text-white shadow-lg">
          <span className="min-w-0 truncate">Dismissed {undo.name}</span>
          <button type="button" onClick={restore} className="inline-flex shrink-0 items-center gap-2 font-semibold underline underline-offset-4"><Undo2 aria-hidden className="size-4" />Undo</button>
        </div>
      )}
      {!canEdit && items.length > 0 && <p className="text-xs text-muted">Matching needs an editor or admin role.</p>}
    </div>
  );
}
