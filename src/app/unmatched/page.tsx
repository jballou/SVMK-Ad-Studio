import { connection } from "next/server";
import { getDb } from "@/db";
import { EmptyState, PageHeader } from "@/components/ui/primitives";
import { Loadable } from "@/components/ui/loadable";
import { UnmatchedList } from "@/components/unmatched/UnmatchedList";
import { listUnmatched } from "@/lib/db/unmatched";

export const metadata = { title: "Unmatched ads · Ad Studio" };

async function Content() {
  await connection();
  const { items, adsByPlatform } = await listUnmatched(await getDb());
  if (items.length === 0) return <EmptyState title="Nothing to match" body="Ads from an uploaded report that Ad Studio can't place by name show up here, so you can match them by hand." />;
  return <UnmatchedList items={items} adsByPlatform={adsByPlatform} />;
}

export default function Unmatched() {
  return (
    <>
      <PageHeader title="Unmatched ads" description="Ads in your uploaded reports that couldn't be placed. Pick the Ad Studio ad each one is, and its numbers come in right away. If the ad isn't in Ad Studio yet, reload the DAM or add it in Asset management, then match it here." />
      <Loadable><Content /></Loadable>
    </>
  );
}
