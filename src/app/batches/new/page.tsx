import { EditGate } from "@/components/auth/edit-gate";
import { connection } from "next/server";
import { customPlatforms, specOverrides } from "@/lib/specs/platforms";
import { PlatformRegistry } from "@/components/ui/platform-registry";
import { BatchWizard } from "@/components/batches/BatchWizard";
import { PageHeader } from "@/components/ui/primitives";
import { getDb } from "@/db";
import { listAds } from "@/lib/db/repo";
import { Loadable } from "@/components/ui/loadable";

export const metadata = { title: "New batch · Ad Studio" };

async function Content() {
  await connection();
  const names = (await listAds(await getDb())).map((a) => a.name);
  const d = new Date();
  const next = new Date(d.getFullYear(), d.getMonth() + 1, 1);
  const defaultMonth = `${next.getFullYear()}-${String(next.getMonth() + 1).padStart(2, "0")}`;
  return <><PlatformRegistry platforms={customPlatforms()} overrides={specOverrides()} /><EditGate><BatchWizard existing={names} defaultMonth={defaultMonth} customRequestUrl={process.env.BRAND_CREATIVE_HUB_URL ?? ""} /></EditGate></>;
}

export default function NewBatch() {
  return (
    <>
      <PageHeader title="New ad or batch" description="Pick one concept for a single ad, or several for a batch. Then add copy, choose platforms, preview and generate every dimension you need." />
      <Loadable><Content /></Loadable>
    </>
  );
}
