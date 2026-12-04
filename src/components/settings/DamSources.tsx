"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { ExternalLink, Plus, Trash2 } from "lucide-react";
import { addDam, removeDam, setDamTarget } from "@/app/settings/dams/actions";
import { useIsAdmin } from "@/components/auth/me";
import { Card } from "@/components/ui/primitives";

const control = "h-10 rounded-tight border border-line bg-white px-4 text-sm text-ink placeholder:text-n-500 focus-visible:border-brand";

export function DamSources({ dams }: { dams: { id: string; name: string; target: boolean }[] }) {
  const admin = useIsAdmin();
  const router = useRouter();
  const [pending, start] = useTransition();
  const [link, setLink] = useState("");
  const [error, setError] = useState("");
  const run = (fn: () => Promise<{ ok: boolean; error?: string }>, after?: () => void) => start(async () => {
    setError("");
    const r = await fn();
    if (!r.ok) setError(r.error ?? "Couldn't do that.");
    else after?.();
    router.refresh();
  });
  return (
    <Card title="Connected DAMs" description="Reload reads every DAM listed here. New assets from Settings → Asset management are added to the one marked as the destination.">
      {dams.length === 0 ? <p className="text-sm text-muted">No DAM connected.</p> : (
        <ul className="divide-y divide-line">
          {dams.map((d) => (
            <li key={d.id} className="flex flex-wrap items-center gap-4 py-2">
              <a href={`https://docs.google.com/spreadsheets/d/${d.id}/edit`} target="_blank" rel="noreferrer" className="inline-flex min-w-0 flex-1 items-center gap-2 text-sm font-medium text-ink hover:underline">
                <span className="truncate">{d.name}</span><ExternalLink aria-hidden className="size-4 shrink-0 text-muted" />
              </a>
              {admin ? (
                <label className="flex items-center gap-2 text-xs text-muted">
                  <input type="radio" name="dam-target" checked={d.target} disabled={pending} onChange={() => run(() => setDamTarget(d.id))} />
                  New assets go here
                </label>
              ) : d.target && <span className="text-xs text-muted">New assets go here</span>}
              {admin && <button type="button" disabled={pending} onClick={() => { if (confirm(`Remove "${d.name}" from Ad Studio? The sheet itself is not touched.`)) run(() => removeDam(d.id)); }} aria-label={`Remove ${d.name}`} className="btn btn-sm btn-ghost"><Trash2 aria-hidden /></button>}
            </li>
          ))}
        </ul>
      )}
      {admin && (
        <form className="mt-4 flex flex-wrap items-center gap-2" onSubmit={(e) => { e.preventDefault(); run(() => addDam(link), () => setLink("")); }}>
          <label className="sr-only" htmlFor="dam-link">DAM sheet link</label>
          <input id="dam-link" value={link} onChange={(e) => setLink(e.target.value)} placeholder="Paste a Google Sheets link" className={`${control} min-w-64 flex-1`} />
          <button type="submit" disabled={pending || !link.trim()} className="btn btn-md btn-secondary"><Plus aria-hidden /> Add DAM</button>
        </form>
      )}
      {error && <p role="alert" className="mt-2 text-sm text-brand-red-500">{error}</p>}
    </Card>
  );
}
