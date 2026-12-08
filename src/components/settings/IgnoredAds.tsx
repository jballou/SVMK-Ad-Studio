"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Undo2 } from "lucide-react";
import { restoreDeletedAdAction, restoreUnmatchedAction } from "@/app/actions";
import { PlatformLogo } from "@/components/ads/PlatformLogo";
import { useCanEdit } from "@/components/auth/me";
import { refreshUnmatched } from "@/components/shell/unmatched";
import { fmtCompact, fmtDate, fmtMoney } from "@/lib/format";
import { platformLabel } from "@/lib/specs/platforms";
import type { IgnoredItem } from "@/lib/db/unmatched";

/** Ads set aside by hand: report lines dismissed from the Unmatched queue, and ads deleted in Ad Studio. Each can be put back. */
export function IgnoredAds({ items }: { items: IgnoredItem[] }) {
  const router = useRouter();
  const canEdit = useCanEdit();
  const [pending, start] = useTransition();
  const [busy, setBusy] = useState("");
  const restore = (i: IgnoredItem) => { setBusy(`${i.type}${i.key}`); start(async () => { if (i.type === "report") await restoreUnmatchedAction(Number(i.key)); else await restoreDeletedAdAction(i.key); refreshUnmatched(); router.refresh(); setBusy(""); }); };
  if (!items.length) return <p className="text-sm text-muted">Nothing is ignored. Report lines you dismiss from Unmatched ads, and ads you delete, are listed here.</p>;
  return (
    <ul className="divide-y divide-line">
      {items.map((i) => (
        <li key={`${i.type}${i.key}`} className="flex flex-wrap items-center gap-4 py-4 first:pt-0 last:pb-0">
          <span className="grid size-8 shrink-0 place-items-center rounded-tight bg-n-150" title={platformLabel(i.platform)}><PlatformLogo platform={i.platform} /></span>
          <div className="min-w-0 flex-1 basis-64">
            <p className="break-words text-sm font-semibold text-ink">{i.name}</p>
            <p className="text-xs text-muted">
              {i.type === "report" ? "Dismissed from Unmatched ads" : "Deleted ad"}{i.at ? ` · ${fmtDate(i.at.slice(0, 10), { month: "short", day: "numeric", year: "numeric" })}` : ""}{i.by ? ` · by ${i.by}` : ""}
              {i.type === "report" && i.impressions ? ` · ${fmtCompact(i.impressions)} impressions · ${fmtMoney(i.spend ?? 0)}` : ""}
            </p>
          </div>
          {canEdit && <button type="button" disabled={pending} onClick={() => restore(i)} className="btn btn-sm btn-secondary shrink-0"><Undo2 aria-hidden className="size-4" />{busy === `${i.type}${i.key}` ? "Restoring…" : "Restore"}</button>}
        </li>
      ))}
    </ul>
  );
}
