import { connection } from "next/server";
import { Card, DataTable, EmptyState } from "@/components/ui/primitives";
import { Loadable } from "@/components/ui/loadable";
import { currentUser, listActivity } from "@/lib/auth/access";

export const metadata = { title: "Activity · Ad Studio" };

const when = (d: Date) => d.toLocaleString("en-US", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit", timeZone: "America/Los_Angeles" });

async function Log() {
  await connection();
  const me = await currentUser();
  if (me?.role !== "admin") return <EmptyState title="Admins only" body="Ask an admin if you need to see sign-ins and changes." />;
  const rows = await listActivity();
  return (
    <Card title="Activity" description="Sign-ins, role changes and edits, newest first. Times are Pacific." padded={false}>
      <div className="px-4 py-4">
        {rows.length === 0 ? <p className="text-sm text-muted">Nothing yet.</p> : (
          <DataTable caption="Activity log" columns={[{ label: "When" }, { label: "Who" }, { label: "What" }, { label: "Detail" }]}>
            {rows.map((r) => (
              <tr key={r.id}>
                <td className="whitespace-nowrap py-2 pr-4 tabular-nums text-brand-neutral-650">{when(r.at)}</td>
                <td className="px-4"><span className="font-medium">{r.name}</span> <span className="text-xs text-muted">{r.email}</span></td>
                <td className="px-4">{r.event}</td>
                <td className="py-2 pl-4 text-brand-neutral-750">{r.detail}</td>
              </tr>
            ))}
          </DataTable>
        )}
      </div>
    </Card>
  );
}

export default function Activity() {
  return <Loadable><Log /></Loadable>;
}
