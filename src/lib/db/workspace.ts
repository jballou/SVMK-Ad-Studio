import "server-only";
import { getDb } from "@/db";
import { groupBy } from "@/lib/analytics/aggregate";
import type { DailyPoint } from "@/lib/analytics/aggregate";
import type { AdRecord } from "@/lib/ads/types";
import { dummyDataOn } from "@/lib/dummy-mode";
import { adDriveId, loadAdTexts } from "@/lib/ads/ad-text";
import { listContentTags } from "@/lib/content-tags/repo";
import { countPeriodRows } from "./periods";
import { getBenchmarks, getDailyMetrics, getGate, getTaxonomy, listAds } from "./repo";

/** Everything the analytics screens need, loaded once per request. */
export async function loadWorkspace() {
  const db = await getDb();
  const [allAds, allDaily, benchmarks, gate, taxonomy, dummy, periodic] = await Promise.all([listAds(db), getDailyMetrics(db), getBenchmarks(db), getGate(db), getTaxonomy(db), dummyDataOn(), countPeriodRows(db)]);
  // With the Dummy data switch off, only real ads (and their numbers) are loaded.
  const visible = dummy ? allAds : allAds.filter((a) => !a.isSample);
  const names = new Set(visible.map((a) => a.name));
  const daily = dummy ? allDaily : allDaily.filter((p) => names.has(p.adName));
  const pointsByAd = groupBy<DailyPoint>(daily, (p) => p.adName);
  // A launch date on the 1st usually comes from the month in the ad's name. When the ad has daily data that starts after its
  // platform's data begins, that first day is the real launch day. An ad whose data starts when the platform's data does was
  // already running, so its real day is unknown and only the month shows (as it does with no daily data at all).
  const firstDay = (name: string) => pointsByAd.get(name)?.reduce((m, p) => (p.day < m ? p.day : m), "9999-99-99");
  const platformStart = new Map<string, string>();
  for (const a of visible) {
    const f = firstDay(a.name);
    if (f && f !== "9999-99-99" && f < (platformStart.get(a.platform) ?? "9999-99-99")) platformStart.set(a.platform, f);
  }
  const ads = visible.map((a) => {
    if (a.launchedAt?.slice(8, 10) !== "01") return a;
    const first = firstDay(a.name);
    if (first === a.launchedAt) return a;
    if (first && first !== "9999-99-99" && first > (platformStart.get(a.platform) ?? first)) return { ...a, launchedAt: first };
    return { ...a, launchMonthOnly: true };
  });
  const library = new Map((await listContentTags()).map((c) => [c.id, c]));
  // An ad's content tag is the number in front of its concept name (368IntuitiveMeetsPowerful...), or its sheet's Content Tag cell.
  for (const a of ads) {
    const id = (a.contentTag || /^(\d{1,6})(?=\D)/.exec(a.conceptKey)?.[1] || "").trim();
    const c = library.get(id);
    if (c) a.content = { id: c.id, topic: c.topic, type: c.type, keywords: c.keywords };
  }
  const texts = await loadAdTexts().catch(() => new Map<string, string>());
  for (const a of ads) { const id = adDriveId(a); const text = id ? texts.get(id) : undefined; if (text) a.copyText = text; }
  const adsByName = new Map<string, AdRecord>(ads.map((a) => [a.name, a]));
  const today = new Date().toLocaleDateString("en-CA");
  // Reports are anchored to the newest data so windows ("last 30 days") are never empty.
  const asOf = daily.reduce((m, p) => (p.day > m ? p.day : m), "0000-00-00");
  return { db, dummy, periodic, ads, adsByName, daily, pointsByAd, benchmarks, gate, taxonomy, today, asOf };
}

export type Workspace = Awaited<ReturnType<typeof loadWorkspace>>;
