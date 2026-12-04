import type { AdRecord } from "@/lib/ads/types";
import { stripSize } from "@/lib/import/copy";
import type { Totals } from "@/lib/metrics/csv";

/** One line of the Copy & LP Repository: an ad (without its size) on a platform, and the page its copy sends people to. */
export interface LpLink { adName: string; platform: string; url: string; geo?: string | null }

/** The same page however it was typed: no scheme, `www.`, query, hash or trailing slash. */
export function normalizeLpUrl(url: string): string {
  try {
    const u = new URL(/^https?:\/\//i.test(url) ? url : `https://${url}`);
    return `${u.hostname.toLowerCase().replace(/^www\./, "")}${u.pathname.replace(/\/+$/, "")}`;
  } catch {
    return url.trim().toLowerCase();
  }
}

/** The path Amplitude reports for a surveymonkey.com page; null for pages on other hosts. */
export function lpSitePath(url: string): string | null {
  const n = normalizeLpUrl(url);
  return n.startsWith("surveymonkey.com/") ? n.slice("surveymonkey.com".length).toLowerCase() : null;
}

export const lpKey = (url: string) => Buffer.from(normalizeLpUrl(url)).toString("base64url");

/** "…/welcome/get-real-results/" -> "Get real results". */
export function lpTitle(url: string): string {
  const path = normalizeLpUrl(url).split("/").slice(1).filter((p) => !["welcome", "learn"].includes(p));
  const last = path[path.length - 1] ?? "Home";
  const t = decodeURIComponent(last).replace(/[-_]+/g, " ").trim();
  return t ? t[0].toUpperCase() + t.slice(1) : "Home";
}

const plat = (p: string) => p.toLowerCase().replace(/[^a-z0-9]/g, "");

export interface LandingPage { key: string; url: string; title: string; ads: AdRecord[]; platforms: string[]; geos: string[]; totals: Totals }

/** Inverts the Ad Gallery: every landing page, with the ads whose copy links to it (matched by ad name without size, and platform). */
export function groupLandingPages(links: LpLink[], ads: AdRecord[], totalsByAd: Map<string, Totals>): LandingPage[] {
  const byCopyKey = new Map<string, AdRecord[]>();
  for (const a of ads) {
    const k = `${stripSize(a.name)}|${plat(a.platform)}`;
    byCopyKey.set(k, [...(byCopyKey.get(k) ?? []), a]);
  }
  const pages = new Map<string, LandingPage & { names: Set<string> }>();
  for (const l of links) {
    const norm = normalizeLpUrl(l.url);
    const p = pages.get(norm) ?? { key: lpKey(l.url), url: l.url, title: lpTitle(l.url), ads: [], platforms: [], geos: [], totals: { spend: 0, impressions: 0, clicks: 0, conversions: 0 }, names: new Set<string>() };
    // Show the nicest spelling of the URL: https with www.
    if (/^https:\/\/www\./.test(l.url) && !/^https:\/\/www\./.test(p.url)) p.url = l.url;
    if (l.geo && !p.geos.includes(l.geo)) p.geos.push(l.geo);
    for (const a of byCopyKey.get(`${l.adName}|${plat(l.platform)}`) ?? []) {
      if (p.names.has(a.name)) continue;
      p.names.add(a.name); p.ads.push(a);
      if (!p.platforms.includes(a.platform)) p.platforms.push(a.platform);
      const t = totalsByAd.get(a.name);
      if (t) { p.totals.spend += t.spend; p.totals.impressions += t.impressions; p.totals.clicks += t.clicks; p.totals.conversions += t.conversions; }
    }
    pages.set(norm, p);
  }
  return [...pages.values()].map(({ names, ...p }) => { void names; return p; }).sort((a, b) => b.ads.length - a.ads.length || a.title.localeCompare(b.title));
}
