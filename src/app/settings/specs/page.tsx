import { connection } from "next/server";
import { getDb } from "@/db";
import { Loadable } from "@/components/ui/loadable";
import { SpecManager, type SpecPlatformView } from "@/components/settings/SpecManager";
import { getSpecOverrides, getSpecSources, listAds } from "@/lib/db/repo";
import { BUILTIN_PLATFORMS, PLACEMENTS, allPlacements, platformLabel } from "@/lib/specs/platforms";
import { fmtDate } from "@/lib/format";

export const metadata = { title: "Ad specs · Ad Studio" };

async function Content() {
  await connection();
  const db = await getDb();
  await listAds(db); // refreshes the spec overrides in memory
  const [sources, overrides] = await Promise.all([getSpecSources(db), getSpecOverrides(db)]);
  const builtinKeys = new Set(PLACEMENTS.map((p) => p.key));
  const placements = allPlacements().filter((p) => builtinKeys.has(p.key));
  const host = (u?: string) => { try { return u ? new URL(u).hostname : ""; } catch { return ""; } };
  const platforms: SpecPlatformView[] = BUILTIN_PLATFORMS.map((key) => {
    const rows = placements.filter((p) => p.platform === key).map((p) => ({
      key: p.key, label: p.label,
      sizes: p.sizes.map((s) => `${s.w}×${s.h}`).join(", "),
      copy: (p.copyLimits ?? []).map((c) => `${c.field} ${c.max}`).join(", "),
      ratio: p.ratioRange ? (p.ratioRange.min === p.ratioRange.max ? p.ratioRange.min.toFixed(2) : `${p.ratioRange.min.toFixed(2)}–${p.ratioRange.max.toFixed(2)}`) : "",
      safe: p.safeZone ? `top ${Math.round(p.safeZone.top * 100)}% / bottom ${Math.round(p.safeZone.bottom * 100)}%` : "",
      verifiedOn: p.verifiedOn ? fmtDate(p.verifiedOn, { month: "short", day: "numeric", year: "numeric" }) : null,
      sourceHost: host(p.sourceUrl),
      overridden: !!overrides[p.key],
    }));
    const guess = sources[key] ?? [...new Set(PLACEMENTS.filter((p) => p.platform === key && p.sourceUrl).map((p) => p.sourceUrl!))];
    return { key, label: platformLabel(key), links: guess.join("\n"), rows };
  }).filter((p) => p.rows.length > 0);
  return <SpecManager platforms={platforms} />;
}

export default function Page() {
  return <Loadable><Content /></Loadable>;
}
