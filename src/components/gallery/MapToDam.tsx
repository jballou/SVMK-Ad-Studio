"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { CloudDownload, LoaderCircle, X } from "lucide-react";
import { damSuggestionsAction, linkAdToDriveAction, mapAdToDamAction, searchDamAdsAction, setAdCampaignAction } from "@/app/actions";
import type { DamChoice } from "@/lib/db/dam";

/**
 * "DAM entry missing" with a way out: lists the DAM ads that look like this one (other size, several candidates, another
 * month) plus a name search, and maps the ad to the one the user picks. Opens by itself once when there are close candidates.
 */
/** What the report's name says about the file, so the choices below can be compared with it. */
function reportFacts(name: string): string {
  const len = /_(\d{1,3})s(?:_|$)/.exec(name)?.[1];
  const size = /_(\d{2,5}x\d{2,5})/i.exec(name)?.[1];
  if (!len && !size) return "";
  return ` (${[len ? `${len}s video` : "", size ?? (len ? "the report doesn't give its dimensions" : "")].filter(Boolean).join(", ")})`;
}

export function MapToDam({ adName, review, linkOnly = false, campaigns = [], campaign = "" }: { adName: string; review: boolean; linkOnly?: boolean; campaigns?: string[]; campaign?: string }) {
  const router = useRouter();
  const dialog = useRef<HTMLDialogElement>(null);
  const [choices, setChoices] = useState<DamChoice[] | null>(null);
  const [found, setFound] = useState<DamChoice[] | null>(null);
  const [picked, setPicked] = useState("");
  const [q, setQ] = useState("");
  const [state, setState] = useState<"idle" | "saving" | "error">("idle");
  const [link, setLink] = useState("");
  const [linkError, setLinkError] = useState("");
  const [camp, setCamp] = useState(campaign);
  const [campState, setCampState] = useState<"idle" | "saving" | "saved" | "error">("idle");
  const seen = `dam-review:${adName}`;

  const load = () => { void damSuggestionsAction(adName).then(setChoices); };
  const open = () => {
    dialog.current?.showModal();
    if (!linkOnly && !choices) load();
  };
  // A close match is worth asking about once; after that the warning stays and this button is there when wanted.
  useEffect(() => {
    if (linkOnly || !review || window.localStorage.getItem(seen)) return;
    dialog.current?.showModal();
    void damSuggestionsAction(adName).then(setChoices);
  }, [review, seen, adName, linkOnly]);
  const close = () => { window.localStorage.setItem(seen, "1"); dialog.current?.close(); };
  const search = async (e: React.FormEvent) => { e.preventDefault(); setFound(await searchDamAdsAction(q)); };
  const save = async () => {
    setState("saving");
    const r = await mapAdToDamAction(adName, picked).catch(() => ({ ok: false }));
    if (!r.ok) return setState("error");
    dialog.current?.close();
    router.refresh();
  };

  const saveLink = async (e: React.FormEvent) => {
    e.preventDefault();
    setLinkError("");
    const r = await linkAdToDriveAction(adName, link).catch(() => ({ error: "Couldn't save that. Try again." }));
    if (r.error) return setLinkError(r.error);
    dialog.current?.close();
    router.refresh();
  };

  const saveCampaign = async (value: string) => {
    setCamp(value);
    if (!value) return;
    setCampState("saving");
    const r = await setAdCampaignAction(adName, value).catch(() => ({ error: "x" }));
    setCampState(r.error ? "error" : "saved");
    if (!r.error) router.refresh();
  };

  const list = (items: DamChoice[]) => (
    <ul className="divide-y divide-brand-neutral-200 rounded-tight border border-brand-neutral-200">
      {items.map((c) => (
        <li key={`${c.platform}:${c.name}`}>
          <label className="flex cursor-pointer items-start gap-4 p-4 hover:bg-brand-neutral-100">
            <input type="radio" name="dam-pick" value={c.name} checked={picked === c.name} onChange={() => setPicked(c.name)} className="mt-0 shrink-0" />
            <span className="min-w-0 flex-1">
              <span className="block break-all text-sm font-medium">{c.name}</span>
              <span className="block text-xs text-brand-neutral-650">{c.platform} · {c.lengths.length ? `${c.lengths.join("/")}s · ` : ""}{c.size}{c.campaign ? ` · ${c.campaign}` : ""}{c.hasFile ? "" : " · no file linked"}</span>
              {c.reason && <span className="block text-xs text-brand-neutral-650">{c.reason}</span>}
            </span>
          </label>
        </li>
      ))}
    </ul>
  );

  return (
    <>
      <button type="button" onClick={open} className="btn btn-sm btn-secondary shrink-0"><CloudDownload aria-hidden className="size-4" />Sync ad</button>
      <dialog ref={dialog} onClose={() => window.localStorage.setItem(seen, "1")} aria-labelledby="map-dam-title" className="m-auto w-[min(40rem,calc(100%-2rem))] rounded-loose border border-brand-neutral-200 bg-card p-0 text-ink backdrop:bg-black/40">
        <div className="flex items-center justify-between border-b border-brand-neutral-200 p-4">
          <h2 id="map-dam-title" className="text-base font-semibold">Sync this ad</h2>
          <button type="button" onClick={close} aria-label="Close" className="btn btn-sm btn-ghost"><X aria-hidden className="size-4" /></button>
        </div>
        <div className="space-y-4 p-4">
          {linkOnly ? <p className="text-sm text-brand-neutral-650"><span className="break-all font-medium text-ink">{adName}</span> comes from the DAM sheet. Paste the Google Drive link to its file to attach it.</p> : (
            <>
          <p className="text-sm text-brand-neutral-650"><span className="break-all font-medium text-ink">{adName}</span> came from an uploaded report{reportFacts(adName)}. Pick the DAM ad it is and its file, campaign and tag carry across, or paste its Google Drive link.</p>
          {choices === null ? <p className="flex items-center gap-2 text-sm text-brand-neutral-650"><LoaderCircle aria-hidden className="size-4 animate-spin" /> Looking…</p> : choices.length ? list(choices) : <p className="text-sm text-brand-neutral-650">No DAM ad has a similar name. Search for it below, or add it to the Ad Repository and click Reload.</p>}
          <form onSubmit={search} className="flex items-end gap-2">
            <label className="min-w-0 flex-1 text-xs font-medium text-brand-neutral-650">Search the DAM by name<input value={q} onChange={(e) => setQ(e.target.value)} className="mt-0 block h-8 w-full rounded-tight border border-brand-neutral-300 bg-white px-2 text-sm text-ink" placeholder="e.g. 117TheAnthem" /></label>
            <button type="submit" className="btn btn-sm btn-secondary">Search</button>
          </form>
          {found && (found.length ? list(found) : <p className="text-sm text-brand-neutral-650">Nothing in the DAM matches “{q}”.</p>)}
            </>
          )}
          {campaigns.length > 0 && (
            <div className="space-y-2 border-t border-brand-neutral-200 pt-4">
              <label className="block text-xs font-medium text-brand-neutral-650">Campaign (from the DAM&apos;s Campaign Index)
                <select value={camp} onChange={(e) => void saveCampaign(e.target.value)} className="mt-0 block h-8 w-full rounded-tight border border-brand-neutral-300 bg-white px-2 text-sm font-normal text-ink">
                  <option value="">{campaign ? "Choose another campaign…" : "No campaign"}</option>
                  {campaigns.map((c) => <option key={c} value={c}>{c}</option>)}
                </select>
              </label>
              {campState === "saved" && <p role="status" className="text-sm text-brand-neutral-650">Saved. The ad now shows under this campaign.</p>}
              {campState === "error" && <p role="alert" className="text-sm text-brand-red-500">Couldn&apos;t save that. Try again.</p>}
            </div>
          )}
          <form onSubmit={saveLink} className="space-y-2 border-t border-brand-neutral-200 pt-4">
            <label className="block text-xs font-medium text-brand-neutral-650">{linkOnly ? "Google Drive link to its file" : "Or paste a Google Drive link to its file"}
              <span className="mt-0 flex items-center gap-2">
                <input value={link} onChange={(e) => { setLink(e.target.value); setLinkError(""); }} className="block h-8 min-w-0 flex-1 rounded-tight border border-brand-neutral-300 bg-white px-2 text-sm font-normal text-ink" placeholder="https://drive.google.com/file/d/…" />
                <button type="submit" disabled={!link.trim()} className="btn btn-sm btn-secondary">Link file</button>
              </span>
            </label>
            {linkError && <p role="alert" className="text-sm text-brand-red-500">{linkError}</p>}
          </form>
          {state === "error" && <p role="alert" className="text-sm text-brand-red-500">Couldn&apos;t save that. Try again.</p>}
        </div>
        <div className="flex justify-end gap-2 border-t border-brand-neutral-200 p-4">
          <button type="button" onClick={close} className="btn btn-sm btn-ghost">Not now</button>
          {!linkOnly && <button type="button" onClick={save} disabled={!picked || state === "saving"} className="btn btn-sm btn-primary">{state === "saving" ? "Saving…" : "Use this DAM ad"}</button>}
        </div>
      </dialog>
    </>
  );
}
