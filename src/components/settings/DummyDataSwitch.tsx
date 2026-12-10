"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { setDummyData } from "@/app/actions";

/** Admins only. One switch for everyone: on shows the demo ads and numbers beside the real ones. Off by default. */
export function DummyDataSwitch({ on: initial }: { on: boolean }) {
  const router = useRouter();
  const [on, setOn] = useState(initial);
  const [pending, start] = useTransition();
  const [error, setError] = useState("");
  const flip = () => {
    const next = !on;
    setError("");
    start(async () => {
      try {
        await setDummyData(next);
        setOn(next);
        router.refresh();
      } catch {
        setError("Couldn't change it. Try again.");
      }
    });
  };
  return (
    <div>
      <button
        type="button" role="switch" aria-checked={on} onClick={flip} disabled={pending}
        className="flex items-center gap-2 rounded-round text-sm font-medium text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-periwinkle-500 disabled:opacity-70"
      >
        <span aria-hidden className={`relative h-6 w-11 rounded-round transition-colors ${on ? "bg-brand-green-600" : "bg-brand-neutral-350"}`}>
          <span className={`absolute top-1 size-4 rounded-round bg-n-50 shadow transition-[left] ${on ? "left-6" : "left-1"}`} />
        </span>
        Dummy data {on ? "on" : "off"}
      </button>
      {error && <p className="mt-2 text-xs text-red-700" role="alert">{error}</p>}
    </div>
  );
}
