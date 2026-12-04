"use client";

import { useSyncExternalStore, type ReactNode } from "react";
import { SESSION_COOKIE, decodeSession } from "@/lib/auth/session";
import { atLeast, isRole, type Role } from "@/lib/auth/roles";

export interface ClientMe { name: string; email: string; role: Role }

// The sign-in cookie gives an instant guess (name and the role it was issued with); /api/me then confirms the real
// role from the database, so a role change shows up without signing in again. The server always re-checks.
let current: ClientMe | null | undefined; // undefined: not read yet
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());

function fromCookie(): ClientMe | null {
  const raw = document.cookie.split("; ").find((c) => c.startsWith(`${SESSION_COOKIE}=`))?.slice(SESSION_COOKIE.length + 1);
  const s = decodeSession(raw);
  return s ? { name: s.name, email: s.email, role: isRole(s.role) ? s.role : "viewer" } : null;
}

let fetching = false;
function refresh() {
  if (fetching) return;
  fetching = true;
  fetch("/api/me", { cache: "no-store" }).then((r) => (r.ok ? r.json() : null)).then((v: ClientMe | null) => {
    current = v && isRole(v.role) ? v : fromCookie();
    emit();
  }).catch(() => {}).finally(() => { fetching = false; });
}

function subscribe(l: () => void) {
  listeners.add(l);
  if (current === undefined) { current = fromCookie(); refresh(); }
  return () => { listeners.delete(l); };
}

export function useMe(): ClientMe | null {
  return useSyncExternalStore(subscribe, () => current ?? null, () => null);
}

/** True for contributors and admins. Viewers (and anyone not yet known) get false. */
export function useCanEdit() { return atLeast(useMe()?.role, "contributor"); }
export function useIsAdmin() { return atLeast(useMe()?.role, "admin"); }

/** Hides edit controls from viewers. Server actions still refuse a viewer who gets around this. */
export function CanEdit({ children, fallback = null }: { children: ReactNode; fallback?: ReactNode }) {
  return useCanEdit() ? <>{children}</> : <>{fallback}</>;
}
export function AdminOnly({ children, fallback = null }: { children: ReactNode; fallback?: ReactNode }) {
  return useIsAdmin() ? <>{children}</> : <>{fallback}</>;
}

/** Call after signing in or out so the next render re-reads who is signed in. */
export function resetMe() { current = undefined; emit(); }
