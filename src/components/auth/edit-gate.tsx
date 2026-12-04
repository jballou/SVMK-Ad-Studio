"use client";

import type { ReactNode } from "react";
import { Eye } from "lucide-react";
import { useCanEdit } from "./me";

/** For viewers, everything inside is read-only: every button, field and menu is disabled. Contributors and admins see it normally. */
export function EditGate({ children, notice = true }: { children: ReactNode; notice?: boolean }) {
  const can = useCanEdit();
  if (can) return <>{children}</>;
  return (
    <>
      {notice && <p className="mb-4 flex items-center gap-2 text-xs text-muted"><Eye className="size-4 shrink-0" aria-hidden />View only. Ask an admin for Contributor access to make changes.</p>}
      <fieldset disabled className="contents [&_button:disabled]:cursor-not-allowed [&_button:disabled]:opacity-60">{children}</fieldset>
    </>
  );
}
