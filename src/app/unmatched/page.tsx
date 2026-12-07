import { connection } from "next/server";
import { getDb } from "@/db";
import { PageHeader } from "@/components/ui/primitives";
import { Loadable } from "@/components/ui/loadable";
import { UnmatchedList } from "@/components/unmatched/UnmatchedList";
import { listQueue } from "@/lib/db/unmatched";

export const metadata = { title: "Unmatched ads · Ad Studio" };

async function Content({ initial }: { initial: { q?: string; type?: string; platform?: string } }) {
  await connection();
  const { items, adsByPlatform, campaigns } = await listQueue(await getDb());
  return <UnmatchedList items={items} adsByPlatform={adsByPlatform} campaigns={campaigns} initial={initial} />;
}

export default async function Unmatched({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const p = await searchParams;
  return (
    <>
      <PageHeader title="Unmatched ads" description="Everything Ad Studio couldn't line up. Missing asset: a report ad with no Ad Studio ad or DAM entry yet. Missing data: an ad with no performance numbers. Fix each from its card." />
      <Loadable><Content initial={{ q: p.q, type: p.type, platform: p.platform }} /></Loadable>
    </>
  );
}
