"use client";

import { useEffect, useState } from "react";
import { initials } from "@/lib/auth/session";
import { useMe } from "@/components/auth/me";

interface Person { email: string; name: string }
const TINTS = ["bg-brand-red-500", "bg-brand-periwinkle-500", "bg-brand-green-600", "bg-brand-orange-600", "bg-brand-yellow-500", "bg-brand-neutral-750"];
export const tint = (email: string) => TINTS[[...email].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7) % TINTS.length];
const SHOWN = 5;
const BEAT_MS = 30_000;

/** Everyone in the app right now, as overlapping initials. Checks in every 30 seconds while this tab is visible. */
export function PresenceBubbles() {
  const me = useMe();
  const [people, setPeople] = useState<Person[]>([]);
  const signedIn = !!me;

  useEffect(() => {
    if (!signedIn) return;
    let stop = false;
    const beat = async () => {
      if (document.visibilityState !== "visible") return;
      try {
        const r = await fetch("/api/presence", { method: "POST", cache: "no-store" });
        if (r.ok && !stop) setPeople(await r.json());
      } catch { /* offline: keep the last list */ }
    };
    beat();
    const t = setInterval(beat, BEAT_MS);
    document.addEventListener("visibilitychange", beat);
    return () => { stop = true; clearInterval(t); document.removeEventListener("visibilitychange", beat); };
  }, [signedIn]);

  if (!me || people.length === 0) return null;
  // You first, then everyone else.
  const ordered = [...people].sort((a, b) => Number(b.email === me.email) - Number(a.email === me.email));
  const shown = ordered.slice(0, SHOWN);
  const extra = ordered.length - shown.length;
  return (
    <ul aria-label={`${people.length} ${people.length === 1 ? "person" : "people"} in Ad Studio now`} className="flex items-center">
      {shown.map((p, i) => (
        <li key={p.email} title={p.email === me.email ? `${p.name} (you)` : p.name} style={{ zIndex: shown.length - i }} className={`-ml-2 grid size-8 place-items-center rounded-round border-2 border-paper text-xs font-semibold text-white first:ml-0 ${tint(p.email)}`}>
          <span aria-hidden>{initials(p.name)}</span><span className="sr-only">{p.name}</span>
        </li>
      ))}
      {extra > 0 && <li title={ordered.slice(SHOWN).map((p) => p.name).join(", ")} className="-ml-2 grid size-8 place-items-center rounded-round border-2 border-paper bg-brand-neutral-150 text-xs font-semibold text-ink">+{extra}</li>}
    </ul>
  );
}
