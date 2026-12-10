"use client";

import { useState, useTransition } from "react";
import { DataTable } from "@/components/ui/primitives";
import { moreActivity, type ActivityRow } from "@/app/settings/activity/actions";

const when = (iso: string) => new Date(iso).toLocaleString("en-US", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit", timeZone: "America/Los_Angeles" });

/** The first page comes from the server; Load more adds 25 at a time. */
export function ActivityList({ first, more: firstMore }: { first: ActivityRow[]; more: boolean }) {
  const [rows, setRows] = useState(first);
  const [more, setMore] = useState(firstMore);
  const [error, setError] = useState("");
  const [pending, start] = useTransition();
  const load = () => start(async () => {
    setError("");
    try {
      const next = await moreActivity(rows.length);
      setRows((r) => [...r, ...next.rows.filter((n) => !r.some((x) => x.id === n.id))]);
      setMore(next.more);
    } catch {
      setError("Couldn't load more. Try again.");
    }
  });
  return (
    <>
      <DataTable caption="Activity log" columns={[{ label: "When" }, { label: "Who" }, { label: "What" }, { label: "Detail" }]}>
        {rows.map((r) => (
          <tr key={r.id}>
            <td className="whitespace-nowrap py-2 pr-4 tabular-nums text-brand-neutral-650">{when(r.at)}</td>
            <td className="px-4"><span className="font-medium">{r.name}</span> <span className="text-xs text-muted">{r.email}</span></td>
            <td className="px-4">{r.event}</td>
            <td className="py-2 pl-4 text-brand-neutral-750">{r.detail}</td>
          </tr>
        ))}
      </DataTable>
      <div className="mt-4 flex flex-col items-center gap-2">
        {more && <button type="button" onClick={load} disabled={pending} className="btn btn-md btn-secondary">{pending ? "Loading…" : "Load more"}</button>}
        {error && <p className="text-xs text-red-700" role="alert">{error}</p>}
        {!more && rows.length > 25 && <p className="text-xs text-muted">That&apos;s everything.</p>}
      </div>
    </>
  );
}
