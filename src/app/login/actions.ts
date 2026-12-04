"use server";

import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { SESSION_COOKIE, encodeSession, validateSignIn } from "@/lib/auth/session";
import { currentUser, logActivity, recordSignIn } from "@/lib/auth/access";

export async function signIn(_prev: { error?: string; name?: string; email?: string } | null, form: FormData): Promise<{ error?: string; name?: string; email?: string }> {
  const name = String(form.get("name") ?? ""), email = String(form.get("email") ?? "");
  const r = validateSignIn(name, email);
  if (!r.ok) return { error: r.error, name, email };
  // Readable by the page so the sidebar can show the name. This is a placeholder, not security.
  const me = await recordSignIn(r.user.name, r.user.email);
  (await cookies()).set(SESSION_COOKIE, encodeSession({ ...r.user, role: me.role }), { path: "/", maxAge: 60 * 60 * 24 * 365, sameSite: "lax" });
  const next = String(form.get("next") ?? "/");
  redirect(next.startsWith("/") && !next.startsWith("//") && !next.startsWith("/login") ? next : "/");
}

export async function signOut() {
  const me = await currentUser();
  if (me) await logActivity(me, "Signed out");
  (await cookies()).delete(SESSION_COOKIE);
  redirect("/login");
}
