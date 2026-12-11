import { connection } from "next/server";
import { storageStatus } from "@/db";

/** Tells everyone when saved data can't be read or recent changes aren't being saved. Renders nothing when all is well. */
export async function StorageNotice() {
  await connection();
  const s = storageStatus();
  if (!s || (s.mode === "redis" && !s.saveError)) return null;
  const text = s.mode === "temporary"
    ? "Saved data is temporarily unavailable, so you're seeing an empty workspace and nothing you do now will be kept. Ad Studio is retrying on its own."
    : "Recent changes aren't being saved right now. They're kept in memory until the connection returns, and Ad Studio is retrying on its own.";
  return <div role="status" className="fixed inset-x-0 bottom-4 z-50 mx-auto w-fit max-w-[90vw] rounded-loose border border-line bg-card px-4 py-2 text-sm text-ink shadow-lg">{text}</div>;
}
