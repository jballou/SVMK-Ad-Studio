"use client";

import { useState } from "react";
import { LineChart, type Unit } from "@/components/charts/LineChart";
import { Card } from "@/components/ui/primitives";

type Series = { name: string; color: string; points: { x: string; y: number }[] };

const WINDOWS = [
  { key: "4", label: "4 weeks", weeks: 4 },
  { key: "12", label: "12 weeks", weeks: 12 },
  { key: "26", label: "6 months", weeks: 26 },
  { key: "52", label: "1 year", weeks: 52 },
  { key: "all", label: "All time", weeks: 0 },
] as const;

/** A weekly line chart with its own time-frame control. Gets every week once and trims in the browser, so switching is instant. */
export function TrendCard({ title, label, series, unit, className, initial = "12" }: { title: string; label: string; series: Series[]; unit: Unit; className?: string; initial?: (typeof WINDOWS)[number]["key"] }) {
  const [key, setKey] = useState<(typeof WINDOWS)[number]["key"]>(initial);
  const w = WINDOWS.find((x) => x.key === key)!;
  // Trim every series to the same weeks, so a platform with a short history doesn't stretch the axis.
  const latest = series.flatMap((s) => s.points.map((p) => p.x)).sort().at(-1);
  const cutoff = w.weeks && latest ? new Date(Date.parse(`${latest}T00:00:00Z`) - (w.weeks - 1) * 7 * 86_400_000).toISOString().slice(0, 10) : "";
  const trimmed = series.map((s) => ({ ...s, points: cutoff ? s.points.filter((p) => p.x >= cutoff) : s.points }));
  return (
    <Card
      className={className}
      title={title}
      description={`Weekly, ${w.weeks ? `last ${w.label}` : "all time"}`}
      actions={
        <div role="group" aria-label="Time frame" suppressHydrationWarning className="seg">
          {WINDOWS.map((x) => <button key={x.key} type="button" aria-pressed={x.key === key} onClick={() => setKey(x.key)} className="seg-item">{x.label}</button>)}
        </div>
      }
    >
      <LineChart label={label} series={trimmed} unit={unit} />
    </Card>
  );
}
