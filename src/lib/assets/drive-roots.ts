import "server-only";
import { eq } from "drizzle-orm";
import { getDb } from "@/db";
import * as t from "@/db/schema";
import { DEFAULT_ROOTS } from "@/lib/assets/drive-route";

const KEY = "drive_upload_roots";

/** The Drive folder each of SS and SCS files go under: saved in Settings, else the built-in default. */
export async function getRoots(): Promise<Record<string, string | undefined>> {
  const [row] = await (await getDb()).select().from(t.appSettings).where(eq(t.appSettings.key, KEY));
  const v = (row?.value ?? {}) as Record<string, string | undefined>;
  return { SS: v.SS || DEFAULT_ROOTS.SS, SCS: v.SCS || DEFAULT_ROOTS.SCS };
}

export async function saveRoots(v: { SS?: string; SCS?: string }) {
  await (await getDb()).insert(t.appSettings).values({ key: KEY, value: v }).onConflictDoUpdate({ target: t.appSettings.key, set: { value: v, updatedAt: new Date() } });
}
