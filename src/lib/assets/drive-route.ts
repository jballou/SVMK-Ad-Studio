import type { AssetFields } from "@/lib/assets/naming";

/** The Self Serve folder; SCS is set with DRIVE_ROOT_SCS (or under Settings once added). */
export const DEFAULT_ROOTS: Record<string, string | undefined> = {
  SS: process.env.DRIVE_ROOT_SS ?? "15kR9U4jjS-EC_OGLwrx6ocsSSEoHyzqe",
  SCS: process.env.DRIVE_ROOT_SCS,
};

export interface Folder { id: string; name: string }
export type ListFolders = (parentId: string) => Promise<Folder[]>;

/** Lower-case letters and digits only, so "Gen Biz", "GenBiz" and "GENBIZ" are the same folder. */
export const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, "");

// Form value (normalised) -> other names the Drive folders use for it, also normalised.
const ALIASES: Record<string, string[]> = {
  li: ["linkedin"], yt: ["youtube"], ttd: ["thetradedesk", "tradedesk"], pmax: ["performancemax"], demandgen: ["demandgen"],
  brandawareness: ["awareness"], upsell: ["upsellreengage", "reengage"], hrops: ["hrops"],
};
const candidates = (value: string) => [norm(value), ...(ALIASES[norm(value)] ?? [])];

export const FALLBACK = "toorganize";

export interface Route {
  /** Folder names walked, root first. */
  path: string[];
  /** The folder the file goes in. */
  folderId: string;
  /** Levels that had no matching folder, so the file stopped at (or was filed under "To Organize" in) the level above. */
  missed: string[];
}

/**
 * {SS|SCS root} / {ICP} / {Platform} / {Funnel}. A level with no matching folder falls back to that level's
 * "To Organize" folder; with none of those either, the file stays where it got to. Folders are never created.
 */
export async function routeFolder(f: Pick<AssetFields, "ssScs" | "icp" | "platform" | "funnel">, roots: Record<string, string | undefined>, list: ListFolders): Promise<Route> {
  const rootId = roots[f.ssScs.trim().toUpperCase()];
  if (!rootId) throw new Error(`No Drive folder is set for ${f.ssScs || "this audience"}. Add its folder link in Settings.`);
  const path = [f.ssScs.trim().toUpperCase()];
  const missed: string[] = [];
  let current = rootId;
  let lost = false;
  for (const [level, value] of [["ICP", f.icp], ["Platform", f.platform], ["Funnel stage", f.funnel]] as const) {
    if (lost) { missed.push(level); continue; }
    const kids = await list(current);
    const want = candidates(value);
    const hit = kids.find((k) => want.includes(norm(k.name)));
    if (hit) { current = hit.id; path.push(hit.name); continue; }
    missed.push(level);
    const spare = kids.find((k) => norm(k.name) === FALLBACK);
    if (spare) { current = spare.id; path.push(spare.name); }
    lost = true;
  }
  return { path, folderId: current, missed };
}
