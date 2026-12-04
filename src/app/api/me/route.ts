import { currentUser } from "@/lib/auth/access";

export async function GET() {
  const me = await currentUser();
  return Response.json(me ? { name: me.name, email: me.email, role: me.role } : null, { headers: { "Cache-Control": "no-store" } });
}
