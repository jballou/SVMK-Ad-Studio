"use server";

import { revalidatePath } from "next/cache";
import { and, eq, sql } from "drizzle-orm";
import { flushDb, getDb } from "@/db";
import { users } from "@/db/schema";
import { guard } from "@/lib/auth/access";
import { ROLE_LABEL, isRole } from "@/lib/auth/roles";
import { validateSignIn } from "@/lib/auth/session";

/** Admins change anyone's role. The last admin can't be demoted, so there is always someone who can. */
export async function setUserRole(email: unknown, role: unknown): Promise<{ ok: boolean; error?: string }> {
  const me = await guard("admin");
  if (typeof email !== "string" || !isRole(role)) return { ok: false, error: "Pick a role." };
  const db = await getDb();
  const [target] = await db.select().from(users).where(eq(users.email, email));
  if (!target) return { ok: false, error: "That person isn't in the list." };
  if (target.role === role) return { ok: true };
  if (target.role === "admin") {
    const [{ n }] = await db.select({ n: sql<number>`count(*)::int` }).from(users).where(eq(users.role, "admin"));
    if (n <= 1) return { ok: false, error: "There has to be at least one admin." };
  }
  await db.update(users).set({ role }).where(eq(users.email, email));
  const { logActivity } = await import("@/lib/auth/access");
  await logActivity(me, "Changed role", `${target.name} (${email}): ${ROLE_LABEL[target.role]} to ${ROLE_LABEL[role]}`);
  await flushDb(); // the refreshed list may be served by another server
  revalidatePath("/settings/team");
  return { ok: true };
}

/** Adds someone ahead of their first sign-in, with the role they should start at. */
export async function addUser(emailIn: unknown, roleIn: unknown): Promise<{ ok: boolean; error?: string }> {
  const me = await guard("admin");
  const role = isRole(roleIn) ? roleIn : "viewer";
  const v = validateSignIn("x", String(emailIn ?? ""));
  if (!v.ok) return { ok: false, error: v.error };
  const db = await getDb();
  const [exists] = await db.select().from(users).where(and(eq(users.email, v.user.email)));
  if (exists) return { ok: false, error: "They're already in the list." };
  await db.insert(users).values({ email: v.user.email, name: v.user.email.split("@")[0], role });
  const { logActivity } = await import("@/lib/auth/access");
  await logActivity(me, "Added person", `${v.user.email} as ${ROLE_LABEL[role]}`);
  await flushDb(); // the refreshed list may be served by another server
  revalidatePath("/settings/team");
  return { ok: true };
}
