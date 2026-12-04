"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { ROLES, ROLE_LABEL, type Role } from "@/lib/auth/roles";
import { addUser, setUserRole } from "@/app/settings/team/actions";
import { useIsAdmin } from "@/components/auth/me";
import { ChessQueen, ChevronDown, Glasses, HandHelping } from "lucide-react";

const control = "h-10 rounded-tight border border-line bg-white px-4 text-sm text-ink placeholder:text-n-500 focus-visible:border-brand";
// Each role has its own colour and icon, so a list of people reads at a glance.
const LOOK: Record<Role, { icon: typeof Glasses; tone: string }> = {
  admin: { icon: ChessQueen, tone: "bg-brand-green-100 text-brand-green-600" },
  contributor: { icon: HandHelping, tone: "bg-brand-periwinkle-100 text-brand-periwinkle-800" },
  viewer: { icon: Glasses, tone: "bg-brand-neutral-100 text-brand-neutral-850" },
};
const PILL = "inline-flex h-8 items-center gap-2 rounded-round px-4 text-sm font-medium [&_svg]:size-4 [&_svg]:shrink-0";

function RolePill({ role }: { role: Role }) {
  const { icon: Icon, tone } = LOOK[role];
  return <span className={`${PILL} ${tone}`}><Icon aria-hidden />{ROLE_LABEL[role]}</span>;
}

/** A role picker that looks like its pill. It is a real select underneath, so the keyboard and screen readers work as usual. */
function RoleSelect({ role, label, disabled, onChange }: { role: Role; label: string; disabled?: boolean; onChange: (r: Role) => void }) {
  const { icon: Icon, tone } = LOOK[role];
  return (
    <span className={`relative ${PILL} ${tone} ${disabled ? "opacity-60" : "hover:brightness-95"} focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-brand-periwinkle-500`}>
      <Icon aria-hidden />
      <select aria-label={label} style={{ backgroundImage: "none", paddingRight: 24 }} value={role} disabled={disabled} onChange={(e) => onChange(e.target.value as Role)} className="cursor-pointer appearance-none bg-transparent font-medium outline-none disabled:cursor-not-allowed before:absolute before:inset-0">
        {ROLES.slice().reverse().map((r) => <option key={r} value={r}>{ROLE_LABEL[r]}</option>)}
      </select>
      <ChevronDown aria-hidden className="pointer-events-none absolute right-4" />
    </span>
  );
}

export function RoleCell({ email, role, name }: { email: string; role: Role; name: string }) {
  const admin = useIsAdmin();
  const router = useRouter();
  const [pending, start] = useTransition();
  const [error, setError] = useState("");
  if (!admin) return <RolePill role={role} />;
  return (
    <div className="flex flex-wrap items-center gap-2">
      <RoleSelect role={role} label={`Role for ${name}`} disabled={pending}
        onChange={(r) => { setError(""); start(async () => { const res = await setUserRole(email, r); if (!res.ok) setError(res.error ?? "Couldn't change that."); router.refresh(); }); }} />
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
      <RoleSelect role={role} label="Starting role" onChange={setRole} />
      <button type="submit" disabled={pending || !email.trim()} className="btn btn-md btn-secondary">Add person</button>
    </form>
  );
}
