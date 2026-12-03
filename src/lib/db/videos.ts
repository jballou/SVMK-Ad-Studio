import { eq } from "drizzle-orm";
import * as t from "@/db/schema";
import type { Db } from "@/db";
import { SETTING_KEYS } from "@/lib/settings";
import type { VideoFile } from "@/lib/import/drive";

export interface VideoLibrary { folderId: string; folderName: string; files: VideoFile[]; truncated: boolean; syncedAt: string }

export async function getVideoLibrary(db: Db): Promise<VideoLibrary | null> {
  const [row] = await db.select().from(t.appSettings).where(eq(t.appSettings.key, SETTING_KEYS.videoLibrary));
  const v = row?.value as Partial<VideoLibrary> | undefined;
  return v?.folderId ? { folderId: v.folderId, folderName: v.folderName ?? "", files: v.files ?? [], truncated: !!v.truncated, syncedAt: v.syncedAt ?? "" } : null;
}

export async function saveVideoLibrary(db: Db, lib: VideoLibrary) {
  await db.insert(t.appSettings).values({ key: SETTING_KEYS.videoLibrary, value: lib }).onConflictDoUpdate({ target: t.appSettings.key, set: { value: lib, updatedAt: new Date() } });
}

export async function clearVideoLibrary(db: Db) {
  await db.delete(t.appSettings).where(eq(t.appSettings.key, SETTING_KEYS.videoLibrary));
}
