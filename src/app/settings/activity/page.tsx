import { connection } from "next/server";
import { Card, EmptyState } from "@/components/ui/primitives";
import { Loadable } from "@/components/ui/loadable";
import { ActivityList } from "@/components/settings/ActivityList";
import { currentUser, listActivity } from "@/lib/auth/access";

export const metadata = { title: "Activity · Ad Studio" };

async function Log() {
  await connection();
  const me = await currentUser();
  if (me?.role !== "admin") return <EmptyState title="Admins only" body="Ask an admin if you need to see sign-ins and changes." />;
  const { rows, more } = await listActivity();
  return (
    <Card title="Activity" description="Sign-ins, role changes and edits, newest first. Times are Pacific." padded={false}>
      <div className="px-4 py-4">
        {rows.length === 0 ? <p className="text-sm text-muted">Nothing yet.</p> : <ActivityList first={rows.map((r) => ({ ...r, at: r.at.toISOString() }))} more={more} />}
      </div>
    </Card>
  );
}

export default function Activity() {
  return <Loadable><Log /></Loadable>;
}
