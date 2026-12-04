import type { CopyLimit, Placement } from "./platforms";

/** What a refresh from a platform's spec page changed on a built-in placement. Only these fields can be overridden. */
export interface SpecOverride {
  sizes?: { w: number; h: number }[];
  copyLimits?: CopyLimit[];
  ratioRange?: { min: number; max: number };
  safeZone?: { top: number; bottom: number };
  /** The page it came from and the day an admin approved it. */
  sourceUrl?: string;
  verifiedOn?: string;
}
export type SpecOverrides = Record<string, SpecOverride>;
/** Spec page links an admin saved, by platform. */
export type SpecSources = Record<string, string[]>;

const num = (v: unknown, lo: number, hi: number) => (typeof v === "number" && Number.isFinite(v) && v >= lo && v <= hi ? v : undefined);

/** Keeps only well-formed, in-range values. Used on everything read from the database or sent from the browser. */
export function cleanOverride(raw: unknown): SpecOverride | null {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as Record<string, unknown>;
  const out: SpecOverride = {};
  if (Array.isArray(r.sizes)) {
    const sizes = r.sizes.map((s) => ({ w: num((s as { w?: unknown })?.w, 50, 8000), h: num((s as { h?: unknown })?.h, 50, 8000) })).filter((s): s is { w: number; h: number } => !!s.w && !!s.h).slice(0, 12);
    if (sizes.length) out.sizes = sizes;
  }
  if (Array.isArray(r.copyLimits)) {
    const limits = r.copyLimits.map((c) => ({ field: typeof (c as { field?: unknown })?.field === "string" ? ((c as { field: string }).field).slice(0, 40) : "", max: num((c as { max?: unknown })?.max, 1, 5000) })).filter((c): c is CopyLimit => !!c.field && !!c.max).slice(0, 12);
    if (limits.length) out.copyLimits = limits;
  }
  const rr = r.ratioRange as { min?: unknown; max?: unknown } | undefined;
  const min = num(rr?.min, 0.1, 10), max = num(rr?.max, 0.1, 10);
  if (min && max && min <= max) out.ratioRange = { min, max };
  const sz = r.safeZone as { top?: unknown; bottom?: unknown } | undefined;
  const top = num(sz?.top, 0, 0.5), bottom = num(sz?.bottom, 0, 0.5);
  if (top !== undefined && bottom !== undefined) out.safeZone = { top, bottom };
  if (typeof r.sourceUrl === "string" && /^https:\/\//.test(r.sourceUrl)) out.sourceUrl = r.sourceUrl.slice(0, 500);
  if (typeof r.verifiedOn === "string" && /^\d{4}-\d{2}-\d{2}$/.test(r.verifiedOn)) out.verifiedOn = r.verifiedOn;
  return Object.keys(out).length ? out : null;
}

export function cleanOverrides(raw: unknown): SpecOverrides {
  const out: SpecOverrides = {};
  if (raw && typeof raw === "object") for (const [k, v] of Object.entries(raw)) { const c = cleanOverride(v); if (c) out[k] = c; }
  return out;
}

export function cleanSources(raw: unknown): SpecSources {
  const out: SpecSources = {};
  if (raw && typeof raw === "object") for (const [k, v] of Object.entries(raw)) if (Array.isArray(v)) out[k] = v.filter((u): u is string => typeof u === "string" && /^https:\/\//.test(u)).slice(0, 5);
  return out;
}

/** The built-in placement with an approved refresh laid over it. Copy limits merge by field; the other fields replace. */
export function withOverride(p: Placement, o?: SpecOverride): Placement {
  if (!o) return p;
  const limits = o.copyLimits ? [...(p.copyLimits ?? []).filter((c) => !o.copyLimits!.some((n) => n.field === c.field)), ...o.copyLimits] : p.copyLimits;
  return { ...p, sizes: o.sizes ?? p.sizes, copyLimits: limits, ratioRange: o.ratioRange ?? p.ratioRange, safeZone: o.safeZone ?? p.safeZone, sourceUrl: o.sourceUrl ?? p.sourceUrl, verifiedOn: o.verifiedOn ?? p.verifiedOn };
}
