import "server-only";
import { getDb } from "@/db";
import { getDummyData } from "@/lib/db/repo";

/** Whether the demo ads and numbers show. One switch for everyone, off by default; an admin turns it on in Settings, Data sources. */
export async function dummyDataOn(): Promise<boolean> {
  return getDummyData(await getDb());
}
