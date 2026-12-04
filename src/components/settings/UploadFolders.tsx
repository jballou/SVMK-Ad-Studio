"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { saveUploadRootsAction } from "@/app/actions";
import { useIsAdmin } from "@/components/auth/me";
import { Card } from "@/components/ui/primitives";

const control = "h-10 w-full rounded-tight border border-line bg-white px-4 text-sm text-ink placeholder:text-n-500 focus-visible:border-brand";

/** The Drive folders that Self Serve and SCS uploads are filed under (ICP / platform / funnel folders sit inside). */
export function UploadFolders({ roots }: { roots: { SS?: string; SCS?: string } }) {
  const admin = useIsAdmin();
  const router = useRouter();
  const [pending, start] = useTransition();
  const [v, setV] = useState({ SS: roots.SS ? `https://drive.google.com/drive/folders/${roots.SS}` : "", SCS: roots.SCS ? `https://drive.google.com/drive/folders/${roots.SCS}` : "" });
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const save = () => start(async () => {
    const r = await saveUploadRootsAction(v);
    setMsg(r.ok ? { ok: true, text: "Saved." } : { ok: false, text: r.error });
    router.refresh();
  });
  return (
    <Card title="Drive upload folders" description="Files dropped into Settings → Asset management are uploaded here: SS or SCS folder, then ICP, platform and funnel folders. Folders are never created, so a file stops at the last matching folder (or its To Organize).">
      <div className="max-w-2xl space-y-4">
        {(["SS", "SCS"] as const).map((k) => (
          <label key={k} className="grid gap-2 sm:grid-cols-[8rem_minmax(0,1fr)] sm:items-center sm:gap-4">
            <span className="text-sm font-medium text-ink">{k === "SS" ? "Self Serve (SS)" : "SCS"}</span>
            <input value={v[k]} onChange={(e) => setV((p) => ({ ...p, [k]: e.target.value }))} disabled={!admin} placeholder="https://drive.google.com/drive/folders/…" className={control} />
          </label>
        ))}
        {admin && <div className="flex items-center gap-4"><button type="button" onClick={save} disabled={pending} className="btn btn-md btn-secondary">Save folders</button>{msg && <p role={msg.ok ? "status" : "alert"} className={`text-sm ${msg.ok ? "text-muted" : "text-red-700"}`}>{msg.text}</p>}</div>}
      </div>
    </Card>
  );
}
