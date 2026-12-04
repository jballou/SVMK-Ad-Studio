"use server";

import { revalidatePath } from "next/cache";
import { guard } from "@/lib/auth/access";
import { SheetError, readContentTagSheet } from "@/lib/google/sheets";
import { getTagSheet, replaceContentTags, saveTagSheet, sheetIdOf } from "@/lib/content-tags/repo";

/** Reads the messaging sheet and makes the saved content tags match it. Changing which sheet it reads is for admins. */
export async function syncContentTags(link?: unknown): Promise<{ ok: boolean; error?: string; count?: number }> {
  const current = await getTagSheet();
  const wanted = typeof link === "string" && link.trim() ? sheetIdOf(link) : current.id;
  if (!wanted) return { ok: false, error: "That isn't a Google Sheets link." };
  await guard(wanted === current.id ? "contributor" : "admin", "Synced content tags", wanted === current.id ? undefined : "Changed the sheet");
  try {
    const tags = await readContentTagSheet(wanted);
    await replaceContentTags(tags);
    await saveTagSheet(wanted, new Date().toISOString());
    revalidatePath("/", "layout");
    return { ok: true, count: tags.length };
  } catch (e) {
    return { ok: false, error: e instanceof SheetError ? e.message : "Couldn't read the sheet. Try again in a moment." };
  }
}
