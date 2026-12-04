import { connection } from "next/server";
import { Card } from "@/components/ui/primitives";
import { Loadable } from "@/components/ui/loadable";
import { AssetForm } from "@/components/settings/AssetForm";
import { loadWorkspace } from "@/lib/db/workspace";
import { getDb } from "@/db";
import { listContentTags } from "@/lib/content-tags/repo";
import { listCampaignOptions } from "@/lib/db/dam";

export const metadata = { title: "Asset management · Ad Studio" };

async function Content() {
  await connection();
  const ws = await loadWorkspace();
  const known = await listCampaignOptions(ws.db ?? (await getDb()));
  const tags = (await listContentTags()).map(({ updatedAt: _u, ...t }) => { void _u; return t; });
  const seen = new Set(known.map((k) => k.value));
  const extra = [...new Set(ws.ads.filter((a) => !a.isSample).map((a) => (a.campaign ?? "").trim()).filter((c) => c && !seen.has(c)))].map((value) => ({ value, tags: [] as string[] }));
  const campaigns = [...known, ...extra].sort((a, b) => a.value.localeCompare(b.value));
  return (
    <Card title="New asset">
      <AssetForm campaigns={campaigns} tags={tags} />
    </Card>
  );
}

export default function AssetManagement() {
  return <Loadable><Content /></Loadable>;
}
