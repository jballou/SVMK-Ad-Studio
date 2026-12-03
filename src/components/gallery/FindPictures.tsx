"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { ImageDown, LoaderCircle } from "lucide-react";
import { findDrivePicturesAction } from "@/app/actions";

/** Looks each creative up in Google Drive by concept name and size, and attaches the picture. Safe to repeat. */
export function FindPictures() {
  const router = useRouter();
  const [state, setState] = useState<{ working: boolean; text: string }>({ working: false, text: "" });
  const run = async () => {
    let after = 0, searched = 0, found = 0;
    setState({ working: true, text: "Searching Drive…" });
    try {
      for (let i = 0; i < 200; i += 1) {
        const r = await findDrivePicturesAction(after);
        if (!r.ok) return setState({ working: false, text: r.error });
        searched += r.searched; found += r.found; after = r.nextAfter;
        setState({ working: true, text: `Checked ${searched} sizes, found ${found} pictures…` });
        if (r.done) break;
      }
      setState({ working: false, text: found ? `Found ${found} pictures (${searched} sizes checked).` : `No new pictures found (${searched} sizes checked).` });
      router.refresh();
    } catch {
      setState({ working: false, text: "Something went wrong. Running it again is safe." });
    }
  };
  return (
    <div className="flex items-center gap-4">
      {state.text && <span className="text-sm text-muted" role="status">{state.text}</span>}
      <button type="button" onClick={run} disabled={state.working} className="btn btn-md btn-secondary">{state.working ? <LoaderCircle className="animate-spin" aria-hidden /> : <ImageDown aria-hidden />} Find pictures in Drive</button>
    </div>
  );
}
