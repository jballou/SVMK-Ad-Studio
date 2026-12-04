"use server";

import { revalidatePath } from "next/cache";
import { guard } from "@/lib/auth/access";
import { listDams, saveDams } from "@/lib/dams/repo";
import { sheetIdOf } from "@/lib/content-tags/repo";
import { SheetError, sheetTitle } from "@/lib/google/sheets";

type R = { ok: boolean; error?: string };

export async function addDam(link: unknown, name?: unknown): Promise<R> {
  await guard("admin", "Added a DAM");
  const id = typeof link === "string" ? sheetIdOf(link) : null;
  if (!id) return { ok: false, error: "That isn't a Google Sheets link." };
  const dams = await listDams();
  if (dams.some((d) => d.id === id)) return { ok: false, error: "That DAM is already connected." };
  try {
    const title = typeof name === "string" && name.trim() ? name.trim() : await sheetTitle(id);
    await saveDams([...dams, { id, name: title, target: dams.length === 0 }]);
    revalidatePath("/", "layout");
    return { ok: true };
  } catch (e) {
    return { ok: false, error: e instanceof SheetError ? e.message : "Couldn't open that sheet. Try again in a moment." };
  }
}

export async function removeDam(id: unknown): Promise<R> {
  await guard("admin", "Removed a DAM");
  const dams = await listDams();
  if (typeof id !== "string" || !dams.some((d) => d.id === id)) return { ok: false, error: "That DAM isn't connected." };
  await saveDams(dams.filter((d) => d.id !== id));
  revalidatePath("/", "layout");
  return { ok: true };
}

export async function setDamTarget(id: unknown): Promise<R> {
  await guard("admin", "Changed where new assets go");
  const dams = await listDams();
  if (typeof id !== "string" || !dams.some((d) => d.id === id)) return { ok: false, error: "That DAM isn't connected." };
  await saveDams(dams.map((d) => ({ ...d, target: d.id === id })));
  revalidatePath("/", "layout");
  return { ok: true };
}
