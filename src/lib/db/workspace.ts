import "server-only";
import { getDb } from "@/db";
import { groupBy } from "@/lib/analytics/aggregate";
import type { DailyPoint } from "@/lib/analytics/aggregate";
import type { AdRecord } from "@/lib/ads/types";
import { dummyDataOn } from "@/lib/dummy-mode";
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
  // A launch date on the 1st usually comes from the month in the ad's name. When the ad's daily data starts later that same
  // month, that first day is the real launch day. With no such data only the month is known.
  const ads = visible.map((a) => {
    if (a.launchedAt?.slice(8, 10) !== "01") return a;
    const first = pointsByAd.get(a.name)?.reduce((m, p) => (p.day < m ? p.day : m), "9999-99-99");
    if (first === a.launchedAt) return a;
    if (first && first.slice(0, 7) === a.launchedAt.slice(0, 7)) return { ...a, launchedAt: first };
    return { ...a, launchMonthOnly: true };
  });
  const adsByName = new Map<string, AdRecord>(ads.map((a) => [a.name, a]));
  const today = new Date().toLocaleDateString("en-CA");
  // Reports are anchored to the newest data so windows ("last 30 days") are never empty.
  const asOf = daily.reduce((m, p) => (p.day > m ? p.day : m), "0000-00-00");
  return { db, dummy, periodic, ads, adsByName, daily, pointsByAd, benchmarks, gate, taxonomy, today, asOf };
}

export type Workspace = Awaited<ReturnType<typeof loadWorkspace>>;
