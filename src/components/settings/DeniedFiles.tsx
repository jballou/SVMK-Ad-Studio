"use client";

import { useState } from "react";
import { Check, Copy, ExternalLink } from "lucide-react";
import { platformLabel } from "@/lib/specs/platforms";

const SERVICE_EMAIL = "svc-brandmarketing@surveymonkey.com";

/** The service account's address; click to copy it. */
function EmailCopy({ email }: { email: string }) {
  const [copied, setCopied] = useState(false);
  const copy = async () => {
    try { await navigator.clipboard.writeText(email); setCopied(true); setTimeout(() => setCopied(false), 2000); } catch { /* clipboard blocked */ }
  };
  return (
    <button type="button" onClick={copy} title="Copy the address" aria-label={`Copy ${email}`} className="inline-flex items-center gap-2 rounded-tight border border-line bg-brand-neutral-50 px-2 align-middle font-mono text-xs text-ink hover:bg-brand-neutral-100">
      {email}
      {copied ? <Check className="size-4" aria-hidden /> : <Copy className="size-4" aria-hidden />}
    </button>
  );
}

type Denied = { id: string; names: string[]; platform: string; campaign: string; url: string };

/** The Drive files Reload couldn't open, to share with the service account. Grouped by campaign, since a campaign's files usually sit in one folder. */
export function DeniedFiles({ files, email }: { files: Denied[]; email?: string }) {
  const [copied, setCopied] = useState(false);
  const groups = new Map<string, Denied[]>();
  for (const f of files) groups.set(f.campaign || "No campaign", [...(groups.get(f.campaign || "No campaign") ?? []), f]);
  const copy = async () => {
    const text = files.map((f) => `${f.campaign || "No campaign"}\t${f.names.join(", ")}\t${f.url}`).join("\n");
    try { await navigator.clipboard.writeText(text); setCopied(true); setTimeout(() => setCopied(false), 2000); } catch { /* clipboard blocked */ }
  };
  if (!files.length) return <p className="text-sm text-brand-neutral-750">None so far. Index search lists any file it can&apos;t open here.</p>;
  return (
    <div className="space-y-4">
      <p className="text-sm text-brand-neutral-750">
        Open each file in Drive, find its folder, and share the folder with <EmailCopy email={email || SERVICE_EMAIL} /> (Viewer is enough). Sharing a folder covers every file in it. Then run Index search again.
      </p>
      <div className="flex items-center justify-between gap-4">
        <p className="text-sm font-medium text-ink">{files.length} file{files.length === 1 ? "" : "s"} · {groups.size} campaign{groups.size === 1 ? "" : "s"}</p>
        <button type="button" onClick={copy} className="btn btn-sm btn-secondary">{copied ? <Check className="size-3.5" aria-hidden /> : <Copy className="size-3.5" aria-hidden />} {copied ? "Copied" : "Copy list"}</button>
      </div>
      <div className="max-h-96 overflow-auto rounded-tight border border-line">
        {[...groups].map(([campaign, list]) => (
          <section key={campaign} className="border-b border-line last:border-b-0">
            <h3 className="sticky top-0 bg-brand-neutral-50 px-4 py-2 text-xs font-semibold text-ink">{campaign} <span className="font-normal text-muted">· {list.length}</span></h3>
            <ul className="divide-y divide-line">
              {list.map((f) => (
                <li key={f.id} className="flex items-center gap-4 px-4 py-2 text-sm">
                  <span className="min-w-0 flex-1 break-all text-ink">{f.names.join(", ")}</span>
                  <span className="shrink-0 text-xs text-muted">{platformLabel(f.platform)}</span>
                  <a href={f.url} target="_blank" rel="noreferrer" className="inline-flex shrink-0 items-center gap-2 text-xs underline underline-offset-4">Open in Drive <ExternalLink className="size-3" aria-hidden /></a>
                </li>
              ))}
            </ul>
          </section>
        ))}
      </div>
    </div>
  );
}
