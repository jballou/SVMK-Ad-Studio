"use client";

import { useState } from "react";
import { Check, Copy } from "lucide-react";

const CHART = (event: string) =>
  `Create an Event Segmentation chart for the event "${event}". Measure it as Event Totals, group by Page Path, set the interval to Daily, and use the last 90 days. Show it as a table so each page is a row and each day is a column.`;

const PROMPTS = [
  { label: "Page views", prompt: CHART("[Amplitude] Page Viewed") },
  { label: "Form fills", prompt: CHART("Sales Lead Submitted Form") },
  { label: "Sign-ups", prompt: CHART("Sign Up") },
];

/** The exact words to give Amplitude's AI chat for each of the three charts this page reads, each with a copy button. */
export function AmplitudePrompts() {
  const [copied, setCopied] = useState<string | null>(null);
  const copy = async (label: string, text: string) => {
    try { await navigator.clipboard.writeText(text); setCopied(label); setTimeout(() => setCopied((c) => (c === label ? null : c)), 2000); } catch { /* clipboard blocked */ }
  };
  return (
    <div className="mt-4 space-y-2">
      <p className="text-xs text-muted">Paste each of these into Amplitude&apos;s AI chat, one chart per event, then download each chart as a CSV and upload them here. Uploading again replaces the days the file covers.</p>
      <ul className="space-y-2">
        {PROMPTS.map((p) => (
          <li key={p.label} className="flex items-start gap-4 rounded-tight border border-line p-4">
            <div className="min-w-0 flex-1">
              <p className="text-xs font-medium text-ink">{p.label}</p>
              <p className="mt-0 text-xs text-muted">{p.prompt}</p>
            </div>
            <button type="button" className="btn btn-sm btn-ghost shrink-0" onClick={() => void copy(p.label, p.prompt)}>
              {copied === p.label ? <Check aria-hidden className="size-4" /> : <Copy aria-hidden className="size-4" />} {copied === p.label ? "Copied" : "Copy"}
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}
