import type { AdRecord, AdStatus, SortKey } from "./types";

export interface AdFilters {
  q?: string;
  topic?: string;
  type?: string;
  /** One platform, or several joined by commas. */
  platform?: string;
  status?: AdStatus;
  persona?: string;
  /** One funnel stage, or several joined by commas. */
  funnel?: string;
  /** One geo, or several joined by commas. */
  geo?: string;
}

export function filterAds(ads: AdRecord[], f: AdFilters): AdRecord[] {
  const q = f.q?.trim().toLowerCase();
  return ads.filter(
    (a) =>
      (!q || a.name.toLowerCase().includes(q) || a.conceptKey.toLowerCase().includes(q) || !!a.content?.keywords.toLowerCase().includes(q) || !!a.content?.topic.toLowerCase().includes(q) || !!a.copyText?.toLowerCase().includes(q) || !!a.copy && [a.copy.headline, a.copy.intro, a.copy.platformHeadline, a.copy.cta].some((c) => c?.toLowerCase().includes(q))) &&
      (!f.topic || a.content?.topic === f.topic) &&
      (!f.type || a.content?.type === f.type) &&
      (!f.platform || f.platform.split(",").includes(a.platform)) &&
      (!f.status || a.status === f.status) &&
      (!f.persona || a.tags.persona.includes(f.persona)) &&
      (!f.funnel || f.funnel.split(",").includes(a.tags.funnel ?? "")) &&
      (!f.geo || f.geo.split(",").some((g) => a.tags.geo?.includes(g))),
  );
}

export function sortAds(ads: AdRecord[], key: SortKey): AdRecord[] {
  const copy = [...ads];
  switch (key) {
    case "launched": // newest first; unlaunched last
      return copy.sort((a, b) => (b.launchedAt ?? "").localeCompare(a.launchedAt ?? "") || a.name.localeCompare(b.name));
    case "platform":
      return copy.sort((a, b) => a.platform.localeCompare(b.platform) || a.name.localeCompare(b.name));
    case "status":
      return copy.sort((a, b) => a.status.localeCompare(b.status) || a.name.localeCompare(b.name));
    default:
      return copy.sort((a, b) => a.name.localeCompare(b.name));
  }
}

/** Pausing records the date; moving back to live clears it. */
export function setStatus(ad: AdRecord, status: AdStatus, today: string): AdRecord {
  return {
    ...ad,
    status,
    pausedAt: status === "paused" ? today : status === "live" ? undefined : ad.pausedAt,
  };
}

export function distinct(ads: AdRecord[], pick: (a: AdRecord) => string[]): string[] {
  return [...new Set(ads.flatMap(pick))].sort();
}
