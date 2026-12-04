"use client";
import { useCanEdit } from "@/components/auth/me";

import { useRef, useState } from "react";
import { LoaderCircle, Upload } from "lucide-react";
import { useRouter } from "next/navigation";
import { importLpSiteAction } from "@/app/actions";
import { parseAmplitudeExport } from "@/lib/landing/amplitude";
import { decodeExport } from "@/lib/metrics/csv";

const LABEL = { views: "page views", forms: "form fills", signups: "sign-ups" } as const;

/** Drop one or more Amplitude chart exports (CSV): page viewed, sales lead submitted form, sign up. */
function UploadAmplitudeInner() {
  const router = useRouter();
  const input = useRef<HTMLInputElement>(null);
  const [state, setState] = useState<{ busy: boolean; lines: string[] }>({ busy: false, lines: [] });

  const run = async (files: File[]) => {
    if (!files.length) return;
    const lines: string[] = [];
    setState({ busy: true, lines });
    for (const f of files) {
      try {
        const parsed = parseAmplitudeExport(decodeExport(await f.arrayBuffer()));
        if ("error" in parsed) { lines.push(`${f.name}: ${parsed.error}`); continue; }
        for (let i = 0; i === 0 || i < parsed.rows.length; i += 10000) {
          await importLpSiteAction({ metric: parsed.metric, from: parsed.from, to: parsed.to, first: i === 0, rows: parsed.rows.slice(i, i + 10000) });
          if (!parsed.rows.length) break;
        }
        lines.push(`${f.name}: ${parsed.paths.toLocaleString("en-US")} pages of ${LABEL[parsed.metric]}, ${parsed.from} to ${parsed.to}.`);
      } catch (e) {
        lines.push(`${f.name}: ${e instanceof Error ? e.message : "Upload failed."}`);
      }
      setState({ busy: true, lines: [...lines] });
    }
    setState({ busy: false, lines });
    router.refresh();
  };

  return (
    <div className="flex flex-col items-start gap-2">
      <input ref={input} type="file" accept=".csv" multiple hidden onChange={(e) => { void run([...(e.target.files ?? [])]); e.target.value = ""; }} />
      <button type="button" className="btn btn-sm btn-secondary" disabled={state.busy} onClick={() => input.current?.click()}>
        {state.busy ? <LoaderCircle aria-hidden className="size-4 animate-spin" /> : <Upload aria-hidden className="size-4" />} Upload Amplitude export
      </button>
      {state.lines.length > 0 && <ul role="status" className="text-xs text-muted">{state.lines.map((l) => <li key={l}>{l}</li>)}</ul>}
    </div>
  );
}

export function UploadAmplitude() {
  return useCanEdit() ? <UploadAmplitudeInner /> : null;
}
