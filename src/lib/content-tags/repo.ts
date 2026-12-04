import "server-only";
import { eq, notInArray } from "drizzle-orm";
import { getDb } from "@/db";
import * as t from "@/db/schema";
import type { ContentTag } from "./parse";

export const DEFAULT_TAG_SHEET = process.env.CONTENT_TAG_SHEET_ID ?? "1CC9bZ5lWXtQdCZ8Wk7ld3mz1uNFjOZ4fSz59oojSC80";
const KEY = "content_tags_sheet";

/** A sheet's ID from a pasted link or the bare ID. */
export const sheetIdOf = (v: string) => /\/d\/([\w-]{20,})/.exec(v)?.[1] ?? (/^[\w-]{20,}$/.test(v.trim()) ? v.trim() : null);

export async function listContentTags(): Promise<(ContentTag & { updatedAt: Date })[]> {
  // Until migration 0019 has run the table doesn't exist; the rest of the app should carry on without content tags.
  try {
    const rows = await (await getDb()).select().from(t.contentTags);
    return rows.sort((a, b) => Number(a.id) - Number(b.id));
  } catch (e) {
    console.error("content tags unavailable", e);
    return [];
  }
}

export async function getTagSheet(): Promise<{ id: string; syncedAt?: string }> {
  const [row] = await (await getDb()).select().from(t.appSettings).where(eq(t.appSettings.key, KEY));
  const v = row?.value as { id?: string; syncedAt?: string } | undefined;
  return { id: v?.id || DEFAULT_TAG_SHEET, syncedAt: v?.syncedAt };
}

export async function saveTagSheet(id: string, syncedAt?: string) {
  const value = { id, syncedAt };
  await (await getDb()).insert(t.appSettings).values({ key: KEY, value }).onConflictDoUpdate({ target: t.appSettings.key, set: { value, updatedAt: new Date() } });
}

/** Makes the table match the sheet: new and changed rows are saved, rows no longer in the sheet are removed. */
export async function replaceContentTags(tags: ContentTag[]) {
  const db = await getDb();
  for (const c of tags) await db.insert(t.contentTags).values({ ...c, updatedAt: new Date() }).onConflictDoUpdate({ target: t.contentTags.id, set: { ...c, updatedAt: new Date() } });
  await db.delete(t.contentTags).where(notInArray(t.contentTags.id, tags.map((c) => c.id)));
}
