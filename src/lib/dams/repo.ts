import "server-only";
import { eq } from "drizzle-orm";
import { getDb } from "@/db";
import * as t from "@/db/schema";

const KEY = "dam_sheets";
/** The real DAM (view access only) and the editable duplicate used for testing. */
const ORIGINAL = process.env.DAM_SHEET_ID ?? "1kZd027NQ1wd3c9V73C9fJZZdKT9PMGjyDitJuT9uXKU";
const COPY = process.env.DAM_WRITE_SHEET_ID ?? "1l9fDZYgCxn_6-GTAz640LJu1wR7BwR3n8HQS2nHsP3k";

export interface Dam { id: string; name: string; /** New assets are added to this one. */ target: boolean }
export const DEFAULT_DAMS: Dam[] = [
  { id: ORIGINAL, name: "Paid Marketing | Creative DAM", target: false },
  { id: COPY, name: "Creative DAM (editable copy)", target: true },
];

export async function listDams(): Promise<Dam[]> {
  const [row] = await (await getDb()).select().from(t.appSettings).where(eq(t.appSettings.key, KEY));
  const v = row?.value as { dams?: Dam[] } | undefined;
  return Array.isArray(v?.dams) ? v.dams : DEFAULT_DAMS;
}

export async function saveDams(dams: Dam[]) {
  // Exactly one target when there is any DAM.
  const fixed = dams.map((d, i) => ({ ...d, target: dams.some((x) => x.target) ? d.target && dams.findIndex((x) => x.target) === i : i === 0 }));
  const value = { dams: fixed };
  await (await getDb()).insert(t.appSettings).values({ key: KEY, value }).onConflictDoUpdate({ target: t.appSettings.key, set: { value, updatedAt: new Date() } });
}

export async function writeTarget(): Promise<Dam | undefined> {
  const d = await listDams();
  return d.find((x) => x.target) ?? d[0];
}
