export interface Caption { start: number; end: number; text: string }

/** Index of the caption being spoken at `t` seconds, or the last one that has finished; -1 before the first. */
export function activeCaption(caps: Caption[], t: number): number {
  let lo = 0, hi = caps.length - 1, at = -1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    if (caps[mid].start <= t) { at = mid; lo = mid + 1; } else hi = mid - 1;
  }
  return at;
}

/** What a speech-to-text answer's segments become: trimmed, in order, empty ones dropped. */
export function toCaptions(segments: unknown): Caption[] {
  if (!Array.isArray(segments)) return [];
  return segments
    .flatMap((s) => {
      const r = (s ?? {}) as { start?: unknown; end?: unknown; text?: unknown };
      const text = typeof r.text === "string" ? r.text.trim().replace(/\s+/g, " ") : "";
      return text && typeof r.start === "number" && typeof r.end === "number" ? [{ start: r.start, end: r.end, text }] : [];
    })
    .sort((a, b) => a.start - b.start);
}
