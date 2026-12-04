"use client";
import { useCanEdit } from "@/components/auth/me";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { LoaderCircle, RefreshCw } from "lucide-react";
import { syncVideoFolderAction } from "@/app/actions";

/** The Drive folder of video content that isn't an ad (brand films, customer stories, social cuts). Shown in the Video Gallery. */
function VideoFolderInner({ saved }: { saved: string }) {
  const router = useRouter();
  const [value, setValue] = useState(saved);
  const [state, setState] = useState<{ working: boolean; text: string; error?: boolean }>({ working: false, text: "" });
  const run = async (input?: string) => {
    setState({ working: true, text: "Reading the folder…" });
    const r = await syncVideoFolderAction(input);
    if (!r.ok) return setState({ working: false, text: r.error, error: true });
    if (r.cleared) { setValue(""); setState({ working: false, text: "Folder removed." }); }
    else setState({ working: false, text: `${r.count} ${r.count === 1 ? "video" : "videos"} found in ${r.name}${r.truncated ? " (first 500 shown)" : ""}.` });
    router.refresh();
  };
  return (
    <form onSubmit={(e) => { e.preventDefault(); void run(value); }} className="space-y-2">
      <label htmlFor="video-folder" className="text-sm font-medium">Drive folder</label>
      <div className="flex flex-wrap items-center gap-2">
        <input id="video-folder" value={value} onChange={(e) => setValue(e.target.value)} placeholder="https://drive.google.com/drive/folders/…" className="min-w-0 flex-1 rounded-tight border border-line bg-background px-4 py-2 text-sm" />
        <button type="submit" disabled={state.working} className="btn btn-sm btn-secondary">{state.working && <LoaderCircle className="animate-spin" aria-hidden />} Save folder</button>
        {saved && <button type="button" disabled={state.working} onClick={() => void run()} className="btn btn-sm btn-ghost"><RefreshCw aria-hidden /> Refresh</button>}
      </div>
      {state.text && <p role="status" className={`text-sm ${state.error ? "text-red-700" : "text-muted"}`}>{state.text}</p>}
    </form>
  );
}

export function VideoFolder(props: React.ComponentProps<typeof VideoFolderInner>) {
  return useCanEdit() ? <VideoFolderInner {...props} /> : null;
}
