"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { ROLES, ROLE_LABEL, type Role } from "@/lib/auth/roles";
import { addUser, setUserRole } from "@/app/settings/team/actions";
import { useIsAdmin } from "@/components/auth/me";
import { Chip } from "@/components/ui/chip";

const control = "h-10 rounded-tight border border-line bg-white px-4 text-sm text-ink placeholder:text-n-500 focus-visible:border-brand";
const VARIANT = { admin: "completed", contributor: "information", viewer: "label" } as const;

export function RoleCell({ email, role, name }: { email: string; role: Role; name: string }) {
  const admin = useIsAdmin();
  const router = useRouter();
  const [pending, start] = useTransition();
  const [error, setError] = useState("");
  if (!admin) return <Chip variant={VARIANT[role]} chevron={false} icon={null}>{ROLE_LABEL[role]}</Chip>;
  return (
    <div className="flex flex-wrap items-center gap-2">
      <select aria-label={`Role for ${name}`} value={role} disabled={pending} className={`${control} h-8 py-0`}
        onChange={(e) => { setError(""); start(async () => { const r = await setUserRole(email, e.target.value); if (!r.ok) setError(r.error ?? "Couldn't change that."); router.refresh(); }); }}>
        {ROLES.slice().reverse().map((r) => <option key={r} value={r}>{ROLE_LABEL[r]}</option>)}
      </select>
      {error && <span role="alert" className="text-xs text-brand-red-500">{error}</span>}
    </div>
  );
}

export function AddPerson() {
  const admin = useIsAdmin();
  const router = useRouter();
  const [pending, start] = useTransition();
  const [email, setEmail] = useState("");
  const [role, setRole] = useState<Role>("viewer");
  const [error, setError] = useState("");
  if (!admin) return null;
  return (
    <form className="flex flex-wrap items-start gap-2" onSubmit={(e) => { e.preventDefault(); setError(""); start(async () => { const r = await addUser(email, role); if (!r.ok) setError(r.error ?? "Couldn't add them."); else setEmail(""); router.refresh(); }); }}>
      <div className="space-y-2">
        <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="name@surveymonkey.com" aria-label="Email to add" className={`${control} w-64`} />
        {error && <p role="alert" className="text-xs text-brand-red-500">{error}</p>}
      </div>
      <select aria-label="Starting role" value={role} onChange={(e) => setRole(e.target.value as Role)} className={control}>
        {ROLES.slice().reverse().map((r) => <option key={r} value={r}>{ROLE_LABEL[r]}</option>)}
      </select>
      <button type="submit" disabled={pending || !email.trim()} className="btn btn-md btn-secondary">Add person</button>
    </form>
  );
}
