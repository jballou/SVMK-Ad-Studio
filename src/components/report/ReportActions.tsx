"use client";

import { useState } from "react";
import { Check, Copy, LoaderCircle, Presentation, Printer } from "lucide-react";
import { exportReportToSlidesAction } from "@/app/actions";
import type { Report } from "@/lib/analytics/report";
import { downloadReportDeck } from "@/lib/report/slides";

/** Print (or save as PDF) the report, or copy its summary as text for a slide or an email. */
export function ReportActions({ summary, report, scope, asOf, selection }: { summary: string; report: Report; scope: string; asOf: string; selection: { from: string; to: string; media: string; platform: string; funnel: string } }) {
  const [copied, setCopied] = useState(false);
  const [building, setBuilding] = useState(false);
  const [error, setError] = useState("");
  const [link, setLink] = useState("");
  const [downloading, setDownloading] = useState(false);
  const exportSlides = async () => {
    setBuilding(true); setError(""); setLink("");
    try {
      const r = await exportReportToSlidesAction(selection);
      if (r.ok) { setLink(r.url); window.open(r.url, "_blank", "noopener"); } else setError(r.error);
    } catch { setError("The slides couldn't be created. Try again, or use Download .pptx."); } finally { setBuilding(false); }
  };
  const download = async () => { setDownloading(true); try { await downloadReportDeck(report, scope, asOf); } finally { setDownloading(false); } };
  const copy = async () => { try { await navigator.clipboard.writeText(summary); setCopied(true); setTimeout(() => setCopied(false), 2_000); } catch { /* clipboard blocked */ } };
  return (
    <div className="flex flex-wrap items-center gap-2 print:hidden">
      {error && <span role="alert" className="text-sm text-brand-red-500">{error}</span>}
      {link && <a href={link} target="_blank" rel="noopener noreferrer" className="text-sm font-medium underline underline-offset-4">Open in Google Slides</a>}
      <button type="button" onClick={exportSlides} disabled={building} className="btn btn-md btn-secondary">{building ? <LoaderCircle aria-hidden className="animate-spin" /> : <Presentation aria-hidden />}{building ? "Creating in Drive…" : "Export to Slides"}</button>
      <button type="button" onClick={download} disabled={downloading} className="btn btn-md btn-ghost">{downloading ? "Building…" : "Download .pptx"}</button>
      <button type="button" onClick={copy} className="btn btn-md btn-secondary">{copied ? <Check aria-hidden /> : <Copy aria-hidden />}{copied ? "Copied" : "Copy summary"}</button>
      <button type="button" onClick={() => window.print()} className="btn btn-md btn-secondary"><Printer aria-hidden /> Print or save as PDF</button>
    </div>
  );
}
