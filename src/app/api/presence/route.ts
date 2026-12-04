import { gt } from "drizzle-orm";
import { getDb } from "@/db";
import { users } from "@/db/schema";
import { currentUser } from "@/lib/auth/access";
import { eq } from "drizzle-orm";

const ONLINE_MS = 90_000;

/** POST: "I'm here". Marks the caller as active and returns everyone active in the last 90 seconds. */
export async function POST() {
  const me = await currentUser();
  if (!me) return Response.json([], { status: 401 });
  const db = await getDb();
  await db.update(users).set({ lastSeenAt: new Date() }).where(eq(users.email, me.email));
  const rows = await db.select({ email: users.email, name: users.name }).from(users).where(gt(users.lastSeenAt, new Date(Date.now() - ONLINE_MS))).orderBy(users.name);
  return Response.json(rows, { headers: { "Cache-Control": "no-store" } });
}
