import { connection } from "next/server";
import { getDb } from "@/db";
import { Card, DataTable, EmptyState, PageHeader } from "@/components/ui/primitives";
import { Loadable } from "@/components/ui/loadable";
import { ImportDam } from "@/components/settings/ImportDam";
import { coverage, listCampaignPlans } from "@/lib/db/dam";
import { loadWorkspace } from "@/lib/db/workspace";
import { PLATFORM_LABEL } from "@/lib/ui/colors";

export const metadata = { title: "Campaigns · Ad Studio" };

async function Content() {
  await connection();
  const ws = await loadWorkspace();
  const plans = await listCampaignPlans(ws.db ?? (await getDb()));
  if (plans.length === 0) {
    return <EmptyState title="No campaign calendar yet" body="Import the Campaign Calendar tab from the DAM sheet to see planned launches next to the ads that are actually live." action={<ImportDam />} />;
  }
  const cov = coverage(plans, ws.ads);
  const live = (campaign: string) => ws.ads.filter((a) => a.campaign?.toLowerCase() === campaign.toLowerCase() && a.status === "live").length;
  const years = [...new Set(plans.map((p) => p.year))].sort().reverse();
  return (
    <div className="space-y-8">
      <Card title="Coverage by platform" description="Ads planned on live calendar rows against ads live in Ad Studio" padded={false}>
        <div className="px-4 py-4">
          <DataTable caption="Planned versus live ads by platform" columns={[{ label: "Platform" }, { label: "Planned", align: "right" }, { label: "Live", align: "right" }, { label: "Gap", align: "right" }]}>
            {cov.map((c) => (
              <tr key={c.platform}>
                <td className="py-2 pr-4 font-medium">{PLATFORM_LABEL[c.platform]}</td>
                <td className="px-4 text-right tabular-nums">{c.planned}</td>
                <td className="px-4 text-right tabular-nums">{c.actual}</td>
                <td className={`py-2 pl-4 text-right tabular-nums ${c.planned > c.actual ? "text-brand-orange-600" : ""}`}>{c.planned > c.actual ? `${c.planned - c.actual} short` : "Covered"}</td>
              </tr>
            ))}
          </DataTable>
        </div>
      </Card>
      {years.map((y) => (
        <Card key={y} title={`${y} calendar`} description={`${plans.filter((p) => p.year === y).length} planned launches`} padded={false}>
          <div className="overflow-x-auto px-4 py-4">
            <DataTable caption={`${y} campaign calendar`} columns={[{ label: "Launch" }, { label: "Campaign" }, { label: "Platform" }, { label: "Funnel" }, { label: "Format" }, { label: "Geo" }, { label: "Planned ads", align: "right" }, { label: "Live in Ad Studio", align: "right" }, { label: "Status" }]}>
              {plans.filter((p) => p.year === y).map((p) => (
                <tr key={p.id}>
                  <td className="py-2 pr-4 whitespace-nowrap">{p.launch}</td>
                  <td className="px-4 font-medium">{p.campaign}</td>
                  <td className="px-4">{p.platform ? PLATFORM_LABEL[p.platform] : p.channel}</td>
                  <td className="px-4">{p.funnel}</td>
                  <td className="px-4">{p.format}</td>
                  <td className="px-4">{p.geo}</td>
                  <td className="px-4 text-right tabular-nums">{p.totalAds ?? ""}</td>
                  <td className="px-4 text-right tabular-nums">{live(p.campaign) || ""}</td>
                  <td className="py-2 pl-4">{p.status}</td>
                </tr>
              ))}
            </DataTable>
          </div>
        </Card>
      ))}
    </div>
  );
}

export default function Campaigns() {
  return (
    <>
      <PageHeader title="Campaigns" description="The campaign calendar: what was planned to launch, and how many ads are live against it." actions={<ImportDam />} />
      <Loadable><Content /></Loadable>
    </>
  );
}
