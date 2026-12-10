import "server-only";
import { cookies } from "next/headers";
import { desc, eq, sql } from "drizzle-orm";
import { getDb } from "@/db";
import { activityLog, users } from "@/db/schema";
import { SESSION_COOKIE, verifySession } from "./token";
import { SEED_ADMINS, atLeast, type Role } from "./roles";

export interface Me { email: string; name: string; role: Role }

export class Forbidden extends Error {
  constructor(msg = "You don't have permission to do that.") { super(msg); }
}

/** The signed-in person with their role from the database (the cookie only says who they claim to be). */
export async function currentUser(): Promise<Me | null> {
  const s = verifySession((await cookies()).get(SESSION_COOKIE)?.value);
  if (!s) return null;
  const db = await getDb();
  let [row] = await db.select().from(users).where(eq(users.email, s.email));
  // A cookie from before roles existed: add them now, at the default level (or admin when pre-approved).
  if (!row) [row] = await db.insert(users).values({ email: s.email, name: s.name, role: SEED_ADMINS.includes(s.email) ? "admin" : "viewer" }).onConflictDoNothing().returning();
  return row ? { email: row.email, name: row.name, role: row.role } : null;
}

export async function logActivity(who: { email: string; name: string }, event: string, detail?: string) {
  try { await (await getDb()).insert(activityLog).values({ email: who.email, name: who.name, event, detail: detail?.slice(0, 500) }); } catch { /* the log must never block the action */ }
}

/** Throws unless the caller has at least this role. Pass an event to record it in the activity log. */
export async function guard(need: Role, event?: string, detail?: string): Promise<Me> {
  const me = await currentUser();
  if (!me || !atLeast(me.role, need)) throw new Forbidden(me ? `${need === "admin" ? "Admins" : "Contributors and admins"} only.` : "Sign in first.");
  if (event) await logActivity(me, event, detail);
  return me;
}

/** Creates the person on first sign-in (viewer, or admin when pre-approved) and keeps their name current. */
export async function recordSignIn(name: string, email: string): Promise<Me> {
  const db = await getDb();
  const role: Role = SEED_ADMINS.includes(email) ? "admin" : "viewer";
  const [row] = await db.insert(users).values({ email, name, role, lastSeenAt: new Date() })
    .onConflictDoUpdate({ target: users.email, set: { name, lastSeenAt: new Date() } }).returning();
  await logActivity({ email, name }, "Signed in");
  return { email: row.email, name: row.name, role: row.role };
}

export async function listUsers() {
  return (await getDb()).select().from(users).orderBy(sql`case ${users.role} when 'admin' then 0 when 'contributor' then 1 else 2 end`, users.name);
}

/** One page of the log, newest first. Asks for one extra row so the caller knows whether there is more. */
export async function listActivity(limit = 25, offset = 0) {
  const rows = await (await getDb()).select().from(activityLog).orderBy(desc(activityLog.at), desc(activityLog.id)).limit(limit + 1).offset(offset);
  return { rows: rows.slice(0, limit), more: rows.length > limit };
}
