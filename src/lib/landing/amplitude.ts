import { parseCsv } from "@/lib/metrics/csv";

export type SiteMetric = "views" | "forms" | "signups";
export interface SiteRow { path: string; day: string; value: number }
export interface SiteExport { metric: SiteMetric; rows: SiteRow[]; days: number; paths: number; from: string; to: string }

/** The event named on the export's third line decides which number the file holds. */
const METRIC_OF: [RegExp, SiteMetric][] = [[/^page viewed$|\[amplitude\] page viewed/i, "views"], [/submitted form|form submitted/i, "forms"], [/^sign ?up$/i, "signups"]];

/** The same page however Amplitude or an ad spells it: no host, query, hash or trailing slash, lower case. */
export const sitePath = (p: string) => (p.trim().split(/[?#]/)[0].replace(/\/+$/, "") || "/").toLowerCase();

/** An Amplitude Event Segmentation CSV: a title block, then one row per page and one column per day. */
export function parseAmplitudeExport(text: string): SiteExport | { error: string } {
  const all = parseCsv(text);
  const head = all.findIndex((r) => /^\d{4}-\d{2}-\d{2}$/.test(r[1] ?? ""));
  if (head < 1) return { error: "This doesn't look like an Amplitude chart export with one column per day." };
  const event = (all.find((r, i) => i < head && i > 0 && r.length > 1)?.[0] ?? "").trim();
  const metric = METRIC_OF.find(([re]) => re.test(event))?.[1];
  if (!metric) return { error: `I don't know what to do with the event "${event}". Expected page viewed, sales lead submitted form or sign up.` };
  const days = all[head].slice(1);
  const sums = new Map<string, number[]>();
  for (const r of all.slice(head + 1)) {
    if (!r[0]?.trim() || !r[0].startsWith("/")) continue;
    const key = sitePath(r[0]);
    const acc = sums.get(key) ?? days.map(() => 0);
    days.forEach((_, i) => { acc[i] += Number(r[i + 1]) || 0; });
    sums.set(key, acc);
  }
  const rows: SiteRow[] = [];
  for (const [path, v] of sums) v.forEach((n, i) => { if (n > 0) rows.push({ path, day: days[i], value: n }); });
  return { metric, rows, days: days.length, paths: sums.size, from: days[0], to: days[days.length - 1] };
}
