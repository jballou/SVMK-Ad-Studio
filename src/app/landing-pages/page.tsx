import { connection } from "next/server";
import { getDb } from "@/db";
import { DataTable, EmptyState, PageHeader } from "@/components/ui/primitives";
import { Loadable } from "@/components/ui/loadable";
import { ImportDam } from "@/components/settings/ImportDam";
import { listLandingPages } from "@/lib/db/dam";
import { PLATFORM_LABEL } from "@/lib/ui/colors";

export const metadata = { title: "Landing pages · Ad Studio" };

async function Content() {
  await connection();
  const pages = await listLandingPages(await getDb());
  if (pages.length === 0) return <EmptyState title="No landing pages yet" body="Import the Landing Page Repository tab from the DAM sheet to keep every ad destination in one place." action={<ImportDam />} />;
  return (
    <div className="overflow-x-auto">
      <DataTable caption="Landing pages" columns={[{ label: "URL" }, { label: "Geo" }, { label: "Funnel" }, { label: "Tier" }, { label: "Intent" }, { label: "Goal" }, { label: "Platform" }, { label: "Status" }]}>
        {pages.map((p) => (
          <tr key={p.id}>
            <td className="max-w-md truncate py-2 pr-4"><a href={p.url} target="_blank" rel="noreferrer" className="underline" title={p.url}>{p.url.replace(/^https?:\/\//, "")}</a></td>
            <td className="px-4">{p.geo}</td><td className="px-4">{p.funnel}</td><td className="px-4">{p.tier}</td><td className="px-4">{p.intent}</td><td className="px-4">{p.goal}</td>
            <td className="px-4">{p.platform ? PLATFORM_LABEL[p.platform] : ""}</td>
            <td className="py-2 pl-4 capitalize">{p.status}</td>
          </tr>
        ))}
      </DataTable>
    </div>
  );
}

export default function LandingPages() {
  return (
    <>
      <PageHeader title="Landing pages" description="Where ads send people, with funnel stage, intent and status." actions={<ImportDam />} />
      <Loadable><Content /></Loadable>
    </>
  );
}
