"use client";

import { useEffect, useRef, useSyncExternalStore } from "react";

const OLD_HOST = "svmk-ad-studio.vercel.app";
const NEW_URL = "https://svmk-ad-studio-ashy.vercel.app";

/** On the retired address only: a pop-up that can't be closed, pointing to the new Ad Studio. */
export function MovedNotice() {
  const ref = useRef<HTMLDialogElement>(null);
  const old = useSyncExternalStore(() => () => {}, () => window.location.hostname === OLD_HOST, () => false);
  useEffect(() => { if (old && ref.current && !ref.current.open) ref.current.showModal(); }, [old]);
  if (!old) return null;
  return (
    <dialog ref={ref} onCancel={(e) => e.preventDefault()} aria-labelledby="moved-title" className="m-auto w-[min(32rem,calc(100%-2rem))] rounded-loose border border-brand-neutral-200 bg-card p-8 text-center text-ink backdrop:bg-black/60">
      <h2 id="moved-title" className="text-xl font-bold">Ad Studio has moved</h2>
      <p className="mt-4 text-sm text-n-800">Ad Studio now lives at <strong>svmk-ad-studio-ashy.vercel.app</strong>. This address is no longer in use, so please switch over and update your bookmarks.</p>
      <a href={NEW_URL} className="btn btn-primary mt-8 w-full">Go to the new Ad Studio</a>
    </dialog>
  );
}
