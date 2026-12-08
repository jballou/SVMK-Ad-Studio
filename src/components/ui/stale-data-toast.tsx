"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { Upload, X } from "lucide-react";
import { fmtDate } from "@/lib/format";

const LIMIT_DAYS = 30;

/** A reminder at the top of the screen when the newest performance data is older than 30 days. Closing it keeps it away for the rest of the session. */
export function StaleDataToast({ asOf, days }: { asOf: string; days: number }) {
  const key = `stale-data-dismissed:${asOf}`;
  const [shown, setShown] = useState(false);
  useEffect(() => {
    if (days <= LIMIT_DAYS) return;
    let dismissed = false;
    try { dismissed = sessionStorage.getItem(key) === "1"; } catch { /* storage unavailable */ }
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (!dismissed) setShown(true);
  }, [days, key]);
  if (!shown) return null;
  const close = () => { setShown(false); try { sessionStorage.setItem(key, "1"); } catch { /* ignore */ } };
  return (
    <div role="status" className="fixed left-1/2 top-4 z-50 flex max-w-[calc(100vw-32px)] -translate-x-1/2 items-center gap-4 rounded-loose bg-ink px-4 py-2 text-sm text-white shadow-lg">
      <span className="min-w-0">Performance data is {days} days old (latest {fmtDate(asOf, { month: "short", day: "numeric" })}). Time for a fresh upload.</span>
      <Link href="/settings" className="inline-flex shrink-0 items-center gap-2 font-semibold underline underline-offset-4"><Upload aria-hidden className="size-4" />Upload</Link>
      <button type="button" onClick={close} aria-label="Dismiss reminder" className="grid size-8 shrink-0 place-items-center rounded-round hover:bg-white/10"><X aria-hidden className="size-4" /></button>
    </div>
  );
}
