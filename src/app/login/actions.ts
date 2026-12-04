"use server";

import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { USER_COOKIE, safeNext, validateSignIn } from "@/lib/auth/session";
import { SESSION_COOKIE, SESSION_SECONDS, signSession } from "@/lib/auth/token";
import { currentUser, logActivity, recordSignIn } from "@/lib/auth/access";
import { oauthConfigured } from "@/lib/google/oauth";

/** Typed-in sign-in, for local development only. Wherever Google sign-in is set up (or in production) it is refused. */
export async function signIn(_prev: { error?: string; name?: string; email?: string } | null, form: FormData): Promise<{ error?: string; name?: string; email?: string }> {
  const name = String(form.get("name") ?? ""), email = String(form.get("email") ?? "");
  if (process.env.NODE_ENV === "production" || oauthConfigured()) return { error: "Sign in with Google.", name, email };
  const r = validateSignIn(name, email);
  if (!r.ok) return { error: r.error, name, email };
  const me = await recordSignIn(r.user.name, r.user.email);
  const jar = await cookies();
  jar.set(SESSION_COOKIE, signSession(r.user), { path: "/", maxAge: SESSION_SECONDS, sameSite: "lax", httpOnly: true });
  jar.set(USER_COOKIE, JSON.stringify({ ...r.user, role: me.role }), { path: "/", maxAge: SESSION_SECONDS, sameSite: "lax" });
  redirect(safeNext(String(form.get("next") ?? "/")));
}

export async function signOut() {
  const me = await currentUser();
  if (me) await logActivity(me, "Signed out");
  const jar = await cookies();
  jar.delete(SESSION_COOKIE);
  jar.delete(USER_COOKIE);
  redirect("/login");
}
