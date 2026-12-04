import type { AdRecord } from "@/lib/ads/types";
import type { ManualChecks, ManualCriterion } from "./build";

/** Where a manual-criterion answer came from when a person hasn't set it: the DAM's campaign data, or the AI. */
export interface Assessment { value: boolean; reason: string; source: "dam" | "ai"; at?: string }
export type Assessments = Partial<Record<ManualCriterion, Assessment>>;

/** "Part of an active campaign": the DAM gives the ad a campaign, and that campaign has at least one live ad. */
export function campaignAssessments(ads: Pick<AdRecord, "name" | "campaign" | "status">[]): Map<string, Assessment> {
  const live = new Map<string, number>();
  for (const a of ads) if (a.campaign && a.status === "live") live.set(a.campaign, (live.get(a.campaign) ?? 0) + 1);
  const out = new Map<string, Assessment>();
  for (const a of ads) {
    if (!a.campaign) { out.set(a.name, { value: false, source: "dam", reason: "no campaign is listed for this ad." }); continue; }
    const n = live.get(a.campaign) ?? 0;
    out.set(a.name, n > 0
      ? { value: true, source: "dam", reason: `it is in "${a.campaign}", which has ${n} live ${n === 1 ? "ad" : "ads"}.` }
      : { value: false, source: "dam", reason: `it is in "${a.campaign}", but no ad in that campaign is live.` });
  }
  return out;
}

/** What each criterion counts as: a person's answer wins, then the inferred one. */
export function mergeChecks(human: ManualChecks, auto: Assessments): ManualChecks {
  const out: ManualChecks = { ...human };
  for (const k of Object.keys(auto) as ManualCriterion[]) if (out[k] === undefined) out[k] = auto[k]!.value;
  return out;
}
