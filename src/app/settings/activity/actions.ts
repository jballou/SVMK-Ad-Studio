"use server";

import { guard, listActivity } from "@/lib/auth/access";
import { z } from "zod";

export interface ActivityRow { id: number; at: string; name: string; email: string; event: string; detail: string | null }

/** The next page of the activity log. Admins only. */
export async function moreActivity(offset: number): Promise<{ rows: ActivityRow[]; more: boolean }> {
  await guard("admin", "Viewed activity");
  const { rows, more } = await listActivity(25, z.number().int().min(0).parse(offset));
  return { rows: rows.map((r) => ({ ...r, at: r.at.toISOString() })), more };
}
