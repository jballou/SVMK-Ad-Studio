import { connection } from "next/server";
import { ContentTagsAdmin } from "@/components/settings/ContentTagsAdmin";
import { Loadable } from "@/components/ui/loadable";
import { getTagSheet, listContentTags } from "@/lib/content-tags/repo";

export const metadata = { title: "Content tags · Ad Studio" };

async function Content() {
  await connection();
  const [tags, sheet] = await Promise.all([listContentTags(), getTagSheet()]);
  return <ContentTagsAdmin tags={tags.map(({ updatedAt: _u, ...t }) => { void _u; return t; })} sheetId={sheet.id} syncedAt={sheet.syncedAt} />;
}

export default function Page() {
  return <Loadable><Content /></Loadable>;
}
