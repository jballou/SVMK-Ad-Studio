import { connection } from "next/server";
import { Card } from "@/components/ui/primitives";
import { Loadable } from "@/components/ui/loadable";
import { AssetForm } from "@/components/settings/AssetForm";
import { loadWorkspace } from "@/lib/db/workspace";

export const metadata = { title: "Asset management · Ad Studio" };

async function Content() {
  await connection();
  const ws = await loadWorkspace();
  const campaigns = [...new Set(ws.ads.filter((a) => !a.isSample).map((a) => (a.campaign ?? "").trim()).filter(Boolean))].sort((a, b) => a.localeCompare(b));
  return (
    <Card title="Add assets" description="The Ad Repository tab as a form. File and ad names are built exactly the way the sheet builds them, so nothing is typed twice.">
      <AssetForm campaigns={campaigns} />
    </Card>
  );
}

export default function AssetManagement() {
  return <Loadable><Content /></Loadable>;
}
