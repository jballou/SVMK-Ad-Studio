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
