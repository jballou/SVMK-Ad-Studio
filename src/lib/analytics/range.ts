import { shiftDate } from "./aggregate";

export const RANGES = [
  { key: "30", label: "30 days", days: 30 },
  { key: "60", label: "60 days", days: 60 },
  { key: "90", label: "90 days", days: 90 },
  { key: "all", label: "All time", days: 0 },
] as const;

export type RangeKey = (typeof RANGES)[number]["key"];

export function parseRange(v: string | undefined): RangeKey {
  return RANGES.some((r) => r.key === v) ? (v as RangeKey) : "30";
}

const ISO = /^\d{4}-\d{2}-\d{2}$/;

/** A specific from/to pair (inclusive) from the URL, or undefined when missing or invalid. Compares with the same number of days before. */
export function customBounds(from: string | undefined, to: string | undefined): { from: string; to: string; prevFrom: string; prevTo: string } | undefined {
  if (!from || !to || !ISO.test(from) || !ISO.test(to) || from > to) return undefined;
  const days = Math.round((Date.parse(to) - Date.parse(from)) / 86_400_000) + 1;
  return { from, to, prevFrom: shiftDate(from, -days), prevTo: shiftDate(from, -1) };
}

export function rangeBounds(key: RangeKey, asOf: string): { from: string; to: string; prevFrom?: string; prevTo?: string } {
  const days = RANGES.find((r) => r.key === key)!.days;
  if (!days) return { from: "0000-00-00", to: asOf };
  return { from: shiftDate(asOf, -(days - 1)), to: asOf, prevFrom: shiftDate(asOf, -(2 * days - 1)), prevTo: shiftDate(asOf, -days) };
}

export interface Quarter { key: string; label: string; from: string; to: string }

/** The last `count` calendar quarters up to and including the one `today` is in, oldest first (`Q3 2026` = 2026-07-01 to 2026-09-30). */
export function recentQuarters(today: string, count = 4): Quarter[] {
  const y = Number(today.slice(0, 4)), q = Math.floor((Number(today.slice(5, 7)) - 1) / 3);
  const out: Quarter[] = [];
  for (let i = count - 1; i >= 0; i -= 1) {
    const idx = y * 4 + q - i, yy = Math.floor(idx / 4), qq = idx % 4;
    const from = `${yy}-${String(qq * 3 + 1).padStart(2, "0")}-01`;
    const to = shiftDate(`${qq === 3 ? yy + 1 : yy}-${String(qq === 3 ? 1 : qq * 3 + 4).padStart(2, "0")}-01`, -1);
    out.push({ key: `${yy}-Q${qq + 1}`, label: `Q${qq + 1} ${yy}`, from, to });
  }
  return out;
}

/** `from` and `to` from the URL when both are valid dates in order. */
export function dateRangeParams(from: string | undefined, to: string | undefined): { from: string; to: string } | undefined {
  return from && to && ISO.test(from) && ISO.test(to) && from <= to ? { from, to } : undefined;
}
