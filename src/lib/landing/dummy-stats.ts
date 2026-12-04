import { mulberry32 } from "@/lib/dummy/rng";

/** What Amplitude will report for a landing page. */
export interface LpSiteStats { traffic: number; pageViews: number; bounceRate: number; signups: number; formFills: number }

/** Stand-in numbers for pages with no analytics yet. Stable per page, and scaled by how many ads send people there. */
export function dummySiteStats(key: string, ads: number, clicks: number): LpSiteStats {
  let h = 2166136261;
  for (const ch of key) h = Math.imul(h ^ ch.charCodeAt(0), 16777619);
  const r = mulberry32(h);
  const traffic = Math.round(clicks > 0 ? clicks * (0.7 + r() * 0.2) : (800 + r() * 4200) * Math.max(ads, 1));
  const pageViews = Math.round(traffic * (1.15 + r() * 0.6));
  const bounceRate = Math.round((32 + r() * 38) * 10) / 10;
  const signups = Math.round(traffic * (0.012 + r() * 0.03));
  const formFills = Math.round(traffic * (0.004 + r() * 0.012));
  return { traffic, pageViews, bounceRate, signups, formFills };
}

export interface Stat1 { value: number; sample: boolean }
export interface SiteStats { traffic: Stat1 | null; pageViews: Stat1 | null; bounceRate: Stat1 | null; signups: Stat1 | null; formFills: Stat1 | null }
export interface RealSite { views: number; forms: number; signups: number; has: Record<string, boolean> }

/** On-page numbers for a landing page: the real ones from Amplitude where uploaded, sample ones for the rest while Dummy data is on. */
export function siteStats(key: string, ads: number, clicks: number, real: RealSite | undefined, dummy: boolean): SiteStats | null {
  const d = dummy ? dummySiteStats(key, ads, clicks) : null;
  const pick = (has: boolean, v: number, fake: number | undefined): Stat1 | null => has ? { value: v, sample: false } : fake === undefined ? null : { value: fake, sample: true };
  const out: SiteStats = {
    traffic: pick(false, 0, d?.traffic),
    pageViews: pick(!!real?.has.views, real?.views ?? 0, d?.pageViews),
    bounceRate: pick(false, 0, d?.bounceRate),
    signups: pick(!!real?.has.signups, real?.signups ?? 0, d?.signups),
    formFills: pick(!!real?.has.forms, real?.forms ?? 0, d?.formFills),
  };
  return Object.values(out).some(Boolean) ? out : null;
}
