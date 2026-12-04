"use client";

import { useRouter } from "next/navigation";
import { useRef, useState, useTransition } from "react";
import { Trash2, X } from "lucide-react";
import { deleteAdAction } from "@/app/actions";

/** Deleting needs the word "Delete" typed first, because the ad's numbers go with it. */
export function DeleteAd({ name }: { name: string }) {
  const router = useRouter();
  const dialog = useRef<HTMLDialogElement>(null);
  const [typed, setTyped] = useState("");
  const [error, setError] = useState("");
  const [pending, start] = useTransition();
  const close = () => dialog.current?.close();
  const confirm = (e: React.FormEvent) => {
    e.preventDefault();
    if (typed !== "Delete") return;
    start(async () => {
      setError("");
      try {
        const r = await deleteAdAction(name);
        if (!r.ok) return setError(r.error ?? "Couldn't delete it.");
        router.push("/gallery");
        router.refresh();
      } catch {
        setError("Couldn't delete it. Try again in a moment.");
      }
    });
  };
  return (
    <>
      <button type="button" onClick={() => { setTyped(""); setError(""); dialog.current?.showModal(); }} className="btn btn-sm btn-secondary shrink-0 text-brand-red-500"><Trash2 aria-hidden className="size-4" />Delete ad</button>
      <dialog ref={dialog} aria-labelledby="delete-ad-title" className="m-auto w-[min(32rem,calc(100%-2rem))] rounded-loose border border-brand-neutral-200 bg-card p-0 text-ink backdrop:bg-black/40">
        <form onSubmit={confirm}>
          <div className="flex items-center justify-between border-b border-brand-neutral-200 p-4">
            <h2 id="delete-ad-title" className="text-base font-semibold">Delete this ad?</h2>
            <button type="button" onClick={close} aria-label="Close" className="btn btn-sm btn-ghost"><X aria-hidden className="size-4" /></button>
          </div>
          <div className="space-y-4 p-4 text-sm">
            <p><span className="break-all font-medium">{name}</span> will be removed from the gallery, scorecards and reports in Ad Studio.</p>
            <p className="text-brand-neutral-650">Its Status in each connected DAM is set to Deleted, so Reload won&apos;t bring it back. A DAM Ad Studio can&apos;t edit is left as it is, and Ad Studio keeps the ad hidden anyway. Its performance data stays in the database and your original reports; the app just stops showing it.</p>
            <label className="block text-xs font-medium text-brand-neutral-650">Type Delete to confirm
              <input value={typed} onChange={(e) => setTyped(e.target.value)} autoComplete="off" className="mt-2 block h-10 w-full rounded-tight border border-brand-neutral-250 bg-white px-4 text-sm font-normal text-ink" />
            </label>
            {error && <p role="alert" className="text-brand-red-500">{error}</p>}
          </div>
          <div className="flex justify-end gap-2 border-t border-brand-neutral-200 p-4">
            <button type="button" onClick={close} className="btn btn-md btn-secondary">Cancel</button>
            <button type="submit" disabled={typed !== "Delete" || pending} className="btn btn-md btn-primary bg-brand-red-500">{pending ? "Deleting…" : "Delete ad"}</button>
          </div>
        </form>
      </dialog>
    </>
  );
}
