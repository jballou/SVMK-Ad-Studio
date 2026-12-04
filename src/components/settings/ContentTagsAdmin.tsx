"use client";

import { useRouter } from "next/navigation";
import { useMemo, useState, useTransition } from "react";
import { RefreshCw, Search } from "lucide-react";
import { syncContentTags } from "@/app/settings/content-tags/actions";
import { useCanEdit, useIsAdmin } from "@/components/auth/me";
import { Card } from "@/components/ui/primitives";
import { keywordList, searchTags, type ContentTag } from "@/lib/content-tags/parse";

const control = "h-10 rounded-tight border border-line bg-white px-4 text-sm text-ink placeholder:text-n-500 focus-visible:border-brand";

export function ContentTagsAdmin({ tags, sheetId, syncedAt }: { tags: ContentTag[]; sheetId: string; syncedAt?: string }) {
  const router = useRouter();
  const admin = useIsAdmin();
  const canSync = useCanEdit();
  const [pending, start] = useTransition();
  const [q, setQ] = useState("");
  const [link, setLink] = useState(`https://docs.google.com/spreadsheets/d/${sheetId}/edit`);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const shown = useMemo(() => searchTags(tags, q, 500), [tags, q]);
  const sync = () => start(async () => {
    setMsg(null);
    const r = await syncContentTags(link);
    setMsg(r.ok ? { ok: true, text: `Synced ${r.count} content tags.` } : { ok: false, text: r.error ?? "Couldn't sync." });
    router.refresh();
  });
  return (
    <div className="space-y-6">
      <Card title="Messaging sheet" description="Content tags come from the Brand, Product and Feature tabs of this sheet. Each row's Unique Identifier is the number that goes in ad names, and its keywords (column E) are what the ad has to say.">
        <div className="flex flex-wrap items-center gap-2">
          <label className="sr-only" htmlFor="tag-sheet">Messaging sheet link</label>
          <input id="tag-sheet" value={link} onChange={(e) => setLink(e.target.value)} readOnly={!admin} className={`${control} min-w-64 flex-1`} />
          {canSync && <button type="button" onClick={sync} disabled={pending} className="btn btn-md btn-secondary"><RefreshCw aria-hidden className={pending ? "animate-spin" : ""} /> {pending ? "Syncing…" : "Sync from sheet"}</button>}
        </div>
        <p className="mt-4 text-xs text-muted">{tags.length} content tags{syncedAt ? ` · last synced ${new Date(syncedAt).toLocaleString("en-US", { dateStyle: "medium", timeStyle: "short" })}` : " · not synced yet"}.{!admin && " Only admins can point this at a different sheet."}</p>
        {msg && <p role={msg.ok ? "status" : "alert"} className={`mt-2 text-sm ${msg.ok ? "text-brand-green-600" : "text-brand-red-500"}`}>{msg.text}</p>}
      </Card>
      <Card title="Content tags" padded={false}>
        <div className="border-b border-line p-4">
          <span className="relative block max-w-md"><Search aria-hidden className="pointer-events-none absolute left-4 top-1/2 size-4 -translate-y-1/2 text-brand-neutral-550" /><input type="search" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search content tags" placeholder="Search by number, topic or keyword" className={`${control} w-full pl-10`} /></span>
        </div>
        {shown.length === 0 ? <p className="p-4 text-sm text-muted">{tags.length ? "No content tags match." : "No content tags yet. Sync from the sheet."}</p> : (
          <div className="max-h-[32rem] overflow-auto">
            <table className="w-full text-left text-sm">
              <thead className="sticky top-0 bg-white text-xs text-muted"><tr><th className="px-4 py-2 font-medium">Tag</th><th className="px-4 py-2 font-medium">Topic</th><th className="px-4 py-2 font-medium">Type</th><th className="px-4 py-2 font-medium">Keywords (must use)</th><th className="px-4 py-2 font-medium">Category</th></tr></thead>
              <tbody>
                {shown.map((t) => (
                  <tr key={t.id} className="border-t border-line align-top">
                    <td className="px-4 py-2 font-semibold tabular-nums text-ink">{t.id}</td>
                    <td className="px-4 py-2"><span className="font-medium text-ink">{t.topic}</span>{t.description && <span className="mt-2 line-clamp-2 block text-xs text-muted">{t.description}</span>}</td>
                    <td className="px-4 py-2 text-muted">{t.type}</td>
                    <td className="px-4 py-2"><span className="flex flex-wrap gap-2">{keywordList(t).map((k) => <span key={k} className="rounded-round bg-n-100 px-2 text-xs text-n-800">{k}</span>)}</span></td>
                    <td className="px-4 py-2 text-muted">{t.category}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>
    </div>
  );
}
