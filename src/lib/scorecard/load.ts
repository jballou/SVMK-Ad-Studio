import "server-only";
import type { Db } from "@/db";
import type { AdRecord } from "@/lib/ads/types";
import { getAiAssessments, getChecks } from "@/lib/db/repo";
import type { ManualChecks } from "./build";
import { campaignAssessments, mergeChecks, type Assessments } from "./infer";

/** People's answers, the inferred ones (campaign from the DAM, the rest from the AI), and what scoring uses: a person's answer first. */
export async function loadChecks(db: Db, ads: AdRecord[], period: string) {
  const [human, ai] = await Promise.all([getChecks(db, period), getAiAssessments(db, period)]);
  const camp = campaignAssessments(ads);
  const assess: Record<string, Assessments> = {};
  const merged: Record<string, ManualChecks> = {};
  for (const a of ads) {
    assess[a.name] = { ...(ai[a.name] ?? {}), campaignActive: camp.get(a.name) };
    merged[a.name] = mergeChecks(human[a.name] ?? {}, assess[a.name]);
  }
  return { human, assess, merged };
}
