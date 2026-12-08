import { connection } from "next/server";
import { customPlatforms, specOverrides } from "@/lib/specs/platforms";
import { PlatformRegistry } from "@/components/ui/platform-registry";
import { Scorecards } from "@/components/scorecards/Scorecards";
import { PageHeader } from "@/components/ui/primitives";
import { totalsByAd } from "@/lib/analytics/aggregate";
import { loadChecks } from "@/lib/scorecard/load";
import { periodFor } from "@/lib/db/repo";
import { loadWorkspace } from "@/lib/db/workspace";
import { NoData, noDataReason } from "@/components/ui/no-data";
import { Loadable } from "@/components/ui/loadable";
import { StaleDataToast } from "@/components/ui/stale-data-toast";

export const metadata = { title: "Scorecards · Ad Studio" };

// "today" drives days-live and the learning gate, so this renders per request.
async function Content() {
  await connection();
  const ws = await loadWorkspace();
  const empty = noDataReason(ws);
  if (empty) return <NoData reason={empty} />;
  const period = periodFor(ws.today);
  const { human, assess } = await loadChecks(ws.db, ws.ads, period);
  const staleDays = Math.floor((Date.parse(ws.today) - Date.parse(ws.asOf)) / 86_400_000);
  return <><StaleDataToast asOf={ws.asOf} days={staleDays} /><PlatformRegistry platforms={customPlatforms()} overrides={specOverrides()} /><Scorecards ads={ws.ads} benchmarks={ws.benchmarks} totals={Object.fromEntries(totalsByAd(ws.daily))} checks={human} assess={assess} today={ws.today} gate={ws.gate} period={period} /></>;
}

export default function ScorecardsPage() {
  return (
    <>
      <PageHeader title="Scorecards" description="Each ad scored out of 100% against the same eight criteria. Ads still in the learning phase show “Too early” and are not scored." />
      <Loadable><Content /></Loadable>
    </>
  );
}
