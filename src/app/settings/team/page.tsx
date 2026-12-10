import { connection } from "next/server";
import { Card, DataTable, EmptyState } from "@/components/ui/primitives";
import { Loadable } from "@/components/ui/loadable";
import { AddPerson, RoleCell } from "@/components/settings/TeamAdmin";
import { currentUser, listUsers } from "@/lib/auth/access";
import { fmtDate } from "@/lib/format";

export const metadata = { title: "Team · Ad Studio" };

async function People() {
  await connection();
  if ((await currentUser())?.role !== "admin") return <EmptyState title="Admins only" body="Ask an admin if you need to change who has access." />;
  const people = await listUsers();
  return (
    <Card title="People" description="Viewers can look but not change anything (the default). Contributors can edit and upload. Admins also manage roles and see Activity." padded={false}>
      <div className="space-y-4 px-4 py-4">
        <AddPerson />
        <DataTable caption="Team members" columns={[{ label: "Name" }, { label: "Email" }, { label: "Role" }, { label: "Last active" }]}>
          {people.map((m) => (
            <tr key={m.email}>
              <td className="py-2 pr-4 font-medium">{m.name}</td>
              <td className="px-4 text-brand-neutral-750">{m.email}</td>
              <td className="px-4"><RoleCell email={m.email} role={m.role} name={m.name} /></td>
              <td className="py-2 pl-4 text-brand-neutral-650">{m.lastSeenAt ? fmtDate(m.lastSeenAt.toISOString().slice(0, 10), { month: "short", day: "numeric" }) : "Not yet"}</td>
            </tr>
          ))}
        </DataTable>
      </div>
    </Card>
  );
}

export default function Team() {
  return <Loadable><People /></Loadable>;
}
