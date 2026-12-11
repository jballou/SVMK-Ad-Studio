import { eq } from "drizzle-orm";
import { getDb } from "@/db";
import { users } from "@/db/schema";
import { currentUser } from "@/lib/auth/access";
import { beat } from "@/lib/presence";

const STAMP_EVERY_MS = 60 * 60_000;
const stamped = new Map<string, number>();

/** POST: "I'm here". Returns everyone active recently. Presence lives in Redis or memory, not the database. */
export async function POST() {
  const me = await currentUser();
  if (!me) return Response.json([], { status: 401 });
  const people = await beat({ email: me.email, name: me.name });
  // "Last seen" on the Team page only needs to be roughly right, so the database is touched at most hourly per person.
  const last = stamped.get(me.email) ?? 0;
  if (Date.now() - last > STAMP_EVERY_MS) {
    stamped.set(me.email, Date.now());
    const db = await getDb();
    await db.update(users).set({ lastSeenAt: new Date() }).where(eq(users.email, me.email));
  }
  return Response.json(people, { headers: { "Cache-Control": "no-store" } });
}
