"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { RefreshCw, Undo2 } from "lucide-react";
import { applySpecs, refreshSpecs, revertSpec, saveSpecLinks, type RefreshResult } from "@/app/settings/specs/actions";
import { AdminOnly } from "@/components/auth/me";
import { Chip } from "@/components/ui/chip";
import { Card } from "@/components/ui/primitives";
import type { Proposal } from "@/lib/specs/parse";
import type { SpecOverride } from "@/lib/specs/overrides";

export interface SpecRow { key: string; label: string; sizes: string; copy: string; ratio: string; safe: string; verifiedOn: string | null; sourceHost: string; overridden: boolean }
export interface SpecPlatformView { key: string; label: string; links: string; rows: SpecRow[] }

const control = "w-full rounded-tight border border-line bg-white px-4 py-2 text-sm text-ink placeholder:text-n-500 focus-visible:border-brand";
const sizeText = (s: { w: number; h: number }[]) => s.map((x) => `${x.w}×${x.h}`).join(", ");
const limitText = (l: { field: string; max: number }[]) => l.map((c) => `${c.field} ${c.max}`).join(", ");
const pct = (n: number) => `${Math.round(n * 100)}%`;

function Change({ c }: { c: SpecOverride }) {
  return (
    <ul className="mt-2 space-y-0 text-sm text-ink">
      {c.sizes && <li><span className="text-muted">Sizes → </span>{sizeText(c.sizes)}</li>}
      {c.copyLimits && <li><span className="text-muted">Character limits → </span>{limitText(c.copyLimits)}</li>}
      {c.ratioRange && <li><span className="text-muted">Aspect ratio → </span>{c.ratioRange.min.toFixed(2)} to {c.ratioRange.max.toFixed(2)}</li>}
      {c.safeZone && <li><span className="text-muted">Safe zone → </span>top {pct(c.safeZone.top)}, bottom {pct(c.safeZone.bottom)}</li>}
    </ul>
  );
}

function Platform({ p }: { p: SpecPlatformView }) {
  const router = useRouter();
  const [links, setLinks] = useState(p.links);
  const [pending, start] = useTransition();
  const [msg, setMsg] = useState("");
  const [result, setResult] = useState<RefreshResult | null>(null);
  const [picked, setPicked] = useState<Set<string>>(new Set());

  const run = (f: () => Promise<void>) => start(async () => { setMsg(""); await f(); });
  const refresh = () => run(async () => {
    const saved = await saveSpecLinks(p.key, links);
    if (!saved.ok) { setMsg(saved.error ?? "Couldn't save the links."); return; }
    const r = await refreshSpecs(p.key);
    setResult(r);
    setPicked(new Set(r.proposals.map((x) => x.key)));
    if (!r.ok) setMsg(r.error ?? "Couldn't read the page.");
  });
  const apply = () => run(async () => {
    const items = (result?.proposals ?? []).filter((x) => picked.has(x.key)).map((x) => ({ key: x.key, change: x.change, sourceUrl: x.sourceUrl }));
    const r = await applySpecs(items);
    if (!r.ok) { setMsg(r.error ?? "Couldn't apply."); return; }
    setMsg(`Updated ${r.applied} ${r.applied === 1 ? "placement" : "placements"}. Previews now use these values.`);
    setResult(null);
    router.refresh();
  });
  const toggle = (k: string) => setPicked((s) => { const n = new Set(s); if (n.has(k)) n.delete(k); else n.add(k); return n; });

  return (
    <Card title={p.label} description={`${p.rows.length} placements`}>
      <AdminOnly>
        <div className="mb-6 space-y-2">
          <label htmlFor={`links-${p.key}`} className="text-sm font-medium text-ink">Spec page links <span className="font-normal text-muted">(one per line, https only)</span></label>
          <textarea id={`links-${p.key}`} rows={2} value={links} onChange={(e) => setLinks(e.target.value)} placeholder="https://…" className={control} />
          <div className="flex flex-wrap items-center gap-2">
            <button type="button" disabled={pending || !links.trim()} onClick={refresh} className="btn btn-md btn-secondary"><RefreshCw aria-hidden className={`size-4 ${pending ? "animate-spin" : ""}`} />{pending ? "Reading…" : "Refresh from links"}</button>
            {msg && <span role="status" className="text-sm text-ink">{msg}</span>}
          </div>
          {result && result.pages.some((x) => x.error) && <ul className="text-xs text-brand-red-500">{result.pages.filter((x) => x.error).map((x) => <li key={x.url}>{x.url}: {x.error}</li>)}</ul>}
        </div>

        {result && result.ok && (
          <div className="mb-6 rounded-tight border border-line p-4">
            <h3 className="text-sm font-bold text-ink">{result.proposals.length === 0 ? "No changes found" : `${result.proposals.length} proposed ${result.proposals.length === 1 ? "change" : "changes"}`}</h3>
            <p className="text-xs text-muted">{result.proposals.length === 0 ? `Read ${result.pages.filter((x) => !x.error).length} page(s); every placement the page mentions already matches. Placements it doesn't name are left alone.` : "Check each against the page before applying. Nothing changes until you apply."}</p>
            <ul className="mt-4 divide-y divide-line">
              {result.proposals.map((x: Proposal) => (
                <li key={x.key} className="py-4">
                  <label className="flex items-start gap-4">
                    <input type="checkbox" checked={picked.has(x.key)} onChange={() => toggle(x.key)} className="mt-2 size-4 accent-[var(--color-brand)]" />
                    <span className="min-w-0 flex-1">
                      <span className="block text-sm font-semibold text-ink">{x.label}</span>
                      <Change c={x.change} />
                      <span className="mt-2 block text-xs text-muted [overflow-wrap:anywhere]">From the page: “{x.evidence}”</span>
                    </span>
                  </label>
                </li>
              ))}
            </ul>
            {result.proposals.length > 0 && <div className="mt-4 flex gap-2"><button type="button" disabled={pending || picked.size === 0} onClick={apply} className="btn btn-md btn-primary">Apply {picked.size} selected</button><button type="button" onClick={() => setResult(null)} className="btn btn-md btn-ghost">Discard</button></div>}
          </div>
        )}
      </AdminOnly>

      <div className="overflow-x-auto">
        <table className="w-full text-left text-sm">
          <caption className="sr-only">{p.label} placement specs</caption>
          <thead><tr className="border-b border-line text-xs text-muted"><th scope="col" className="py-2 pr-4 font-medium">Placement</th><th scope="col" className="px-4 font-medium">Sizes</th><th scope="col" className="px-4 font-medium">Limits and zones</th><th scope="col" className="py-2 pl-4 font-medium">Status</th></tr></thead>
          <tbody className="divide-y divide-line">
            {p.rows.map((r) => (
              <tr key={r.key} className="align-top">
                <td className="py-2 pr-4 font-medium text-ink">{r.label}</td>
                <td className="px-4 tabular-nums text-brand-neutral-750">{r.sizes}</td>
                <td className="px-4 text-brand-neutral-750">{[r.copy, r.ratio && `ratio ${r.ratio}`, r.safe && `safe zone ${r.safe}`].filter(Boolean).join(" · ") || "—"}</td>
                <td className="py-2 pl-4">
                  <div className="flex flex-wrap items-center gap-2">
                    {r.verifiedOn ? <Chip variant="completed" chevron={false}>Checked {r.verifiedOn}</Chip> : <Chip variant="pending" chevron={false}>Not checked</Chip>}
                    {r.overridden && <AdminOnly><button type="button" disabled={pending} onClick={() => run(async () => { await revertSpec(r.key); router.refresh(); })} className="btn btn-sm btn-ghost"><Undo2 aria-hidden className="size-4" />Undo</button></AdminOnly>}
                  </div>
                  {r.sourceHost && <span className="mt-2 block text-xs text-muted">{r.sourceHost}</span>}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </Card>
  );
}

export function SpecManager({ platforms }: { platforms: SpecPlatformView[] }) {
  return <div className="space-y-6">{platforms.map((p) => <Platform key={p.key} p={p} />)}</div>;
}
