"use client";

import { useState } from "react";
import { Check, Copy, Printer } from "lucide-react";

/** Print (or save as PDF) the report, or copy its summary as text for a slide or an email. */
export function ReportActions({ summary }: { summary: string }) {
  const [copied, setCopied] = useState(false);
  const copy = async () => { try { await navigator.clipboard.writeText(summary); setCopied(true); setTimeout(() => setCopied(false), 2_000); } catch { /* clipboard blocked */ } };
  return (
    <div className="flex flex-wrap items-center gap-2 print:hidden">
      <button type="button" onClick={copy} className="btn btn-md btn-secondary">{copied ? <Check aria-hidden /> : <Copy aria-hidden />}{copied ? "Copied" : "Copy summary"}</button>
      <button type="button" onClick={() => window.print()} className="btn btn-md btn-secondary"><Printer aria-hidden /> Print or save as PDF</button>
    </div>
  );
}
