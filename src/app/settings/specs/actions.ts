"use server";

import { revalidatePath } from "next/cache";
import { getDb, invalidatePlatforms } from "@/db";
import { getSpecOverrides, getSpecSources, saveSpecOverrides, saveSpecSources } from "@/lib/db/repo";
import { guard } from "@/lib/auth/access";
import { cleanOverride } from "@/lib/specs/overrides";
import { fetchSpecText, SpecFetchError } from "@/lib/specs/fetch";
import { proposeFromText, type Proposal } from "@/lib/specs/parse";
import { BUILTIN_PLATFORMS, PLACEMENTS, allPlacements, platformLabel } from "@/lib/specs/platforms";

const isBuiltinPlatform = (k: unknown): k is string => typeof k === "string" && (BUILTIN_PLATFORMS as readonly string[]).includes(k);
const parseLinks = (text: string) => [...new Set(text.split(/[\s,]+/).map((s) => s.trim()).filter(Boolean))];

/** Saves a platform's spec page links (one per line). */
export async function saveSpecLinks(platform: unknown, text: unknown): Promise<{ ok: boolean; error?: string; links?: string[] }> {
  await guard("admin", "Saved spec links", typeof platform === "string" ? platform : undefined);
  if (!isBuiltinPlatform(platform)) return { ok: false, error: "Pick a platform." };
  const links = parseLinks(String(text ?? ""));
  if (links.length > 5) return { ok: false, error: "At most 5 links per platform." };
  const bad = links.find((l) => { try { return new URL(l).protocol !== "https:"; } catch { return true; } });
  if (bad) return { ok: false, error: `"${bad.slice(0, 60)}" isn't an https:// link.` };
  const db = await getDb();
  await saveSpecSources(db, { ...(await getSpecSources(db)), [platform]: links });
  revalidatePath("/settings/specs");
  return { ok: true, links };
}

export interface RefreshResult { ok: boolean; error?: string; proposals: Proposal[]; checked: number; pages: { url: string; error?: string }[] }

/** Reads each saved link and proposes changes. Nothing is saved until an admin applies them. */
export async function refreshSpecs(platform: unknown): Promise<RefreshResult> {
  await guard("admin", "Refreshed specs", typeof platform === "string" ? platform : undefined);
  if (!isBuiltinPlatform(platform)) return { ok: false, error: "Pick a platform.", proposals: [], checked: 0, pages: [] };
  const db = await getDb();
  const links = (await getSpecSources(db))[platform] ?? [];
  if (links.length === 0) return { ok: false, error: "Add a link first.", proposals: [], checked: 0, pages: [] };
  const placements = allPlacements().filter((p) => p.platform === platform && PLACEMENTS.some((b) => b.key === p.key));
  const pages: RefreshResult["pages"] = [];
  const byKey = new Map<string, Proposal & { url: string }>();
  for (const url of links) {
    try {
      const text = await fetchSpecText(url);
      pages.push({ url });
      for (const p of proposeFromText(text, placements)) if (!byKey.has(p.key)) byKey.set(p.key, { ...p, url });
    } catch (e) {
      pages.push({ url, error: e instanceof SpecFetchError ? e.message : "Couldn't read that page." });
    }
  }
  const proposals: Proposal[] = [...byKey.values()].map(({ url, ...p }) => ({ ...p, sourceUrl: url }));
  const allFailed = pages.every((p) => p.error);
  return { ok: !allFailed, error: allFailed ? pages[0]?.error : undefined, proposals, checked: placements.length, pages };
}

/** Saves the approved changes. Each is checked again here; the browser's copy isn't trusted. */
export async function applySpecs(items: unknown): Promise<{ ok: boolean; error?: string; applied: number }> {
  const me = await guard("admin");
  if (!Array.isArray(items) || items.length === 0) return { ok: false, error: "Nothing selected.", applied: 0 };
  const known = new Set(PLACEMENTS.map((p) => p.key));
  const today = new Date().toISOString().slice(0, 10);
  const db = await getDb();
  const next = { ...(await getSpecOverrides(db)) };
  let applied = 0;
  const labels: string[] = [];
  for (const it of items.slice(0, 100)) {
    const key = (it as { key?: unknown })?.key;
    if (typeof key !== "string" || !known.has(key)) continue;
    const change = cleanOverride({ ...((it as { change?: object }).change ?? {}), sourceUrl: (it as { sourceUrl?: unknown }).sourceUrl, verifiedOn: today });
    if (!change || Object.keys(change).every((k) => k === "sourceUrl" || k === "verifiedOn")) continue;
    const old = next[key] ?? {};
    next[key] = { ...old, ...change, copyLimits: change.copyLimits ? [...(old.copyLimits ?? []).filter((c) => !change.copyLimits!.some((n) => n.field === c.field)), ...change.copyLimits] : old.copyLimits };
    applied++;
    labels.push(PLACEMENTS.find((p) => p.key === key)!.label);
  }
  if (!applied) return { ok: false, error: "Nothing valid to apply.", applied: 0 };
  await saveSpecOverrides(db, next);
  invalidatePlatforms();
  const { logActivity } = await import("@/lib/auth/access");
  await logActivity(me, "Applied spec updates", labels.join(", ").slice(0, 400));
  revalidatePath("/", "layout");
  return { ok: true, applied };
}

/** Goes back to the built-in values for one placement. */
export async function revertSpec(key: unknown): Promise<{ ok: boolean }> {
  const me = await guard("admin");
  if (typeof key !== "string") return { ok: false };
  const db = await getDb();
  const next = { ...(await getSpecOverrides(db)) };
  if (!next[key]) return { ok: true };
  delete next[key];
  await saveSpecOverrides(db, next);
  invalidatePlatforms();
  const { logActivity } = await import("@/lib/auth/access");
  await logActivity(me, "Reverted spec", `${key}${" "}(${platformLabel(PLACEMENTS.find((p) => p.key === key)?.platform ?? "")})`);
  revalidatePath("/", "layout");
  return { ok: true };
}
