// Conversion types. Platforms name the same event differently, so each name is mapped to one key.
// Typed counts live in metrics_daily.extra under `c_<key>`; metrics_daily.conversions is the headline total below.
export const CONV_PREFIX = "c_";

export const CONV_LABEL: Record<string, string> = {
  free_signup: "Free sign-up",
  paid_new: "Paid (first time)",
  paid_repeat: "Paid (returning)",
  paid_signup: "Paid sign-up",
  mql: "MQL",
  enterprise_lead: "Enterprise lead",
  audience_purchase: "Audience purchase",
  homepage_visit: "Homepage visit (page-view pixel)",
};

/** Page-view pixels fire on every visit; they are kept by type but never counted as conversions. */
const NOT_A_CONVERSION = new Set(["homepage_visit"]);
/** The headline "Conversions" is sign-ups and paid. MQL, enterprise leads and audience purchases overlap with them, so they stay separate. */
const HEADLINE = new Set(["free_signup", "paid_new", "paid_repeat", "paid_signup"]);

export function convKey(name: string): string {
  const n = name.trim();
  if (/mql/i.test(n)) return "mql";
  if (/enterprise/i.test(n)) return "enterprise_lead";
  if (/audience purchase/i.test(n)) return "audience_purchase";
  if (/home ?page/i.test(n)) return "homepage_visit";
  if (/free.*sign/i.test(n)) return "free_signup";
  if (/new paid|(paid|purchase).*(first|new)/i.test(n)) return "paid_new";
  if (/repeat paid|(paid|purchase).*(return|repeat)/i.test(n)) return "paid_repeat";
  if (/paid.*sign/i.test(n)) return "paid_signup";
  return n.toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_|_$/g, "").slice(0, 40) || "other";
}

export const labelFor = (key: string) => CONV_LABEL[key] ?? key.replace(/_/g, " ").replace(/^./, (c) => c.toUpperCase());

/** Headline conversions for a day's typed counts. */
export function headlineTotal(conv: Record<string, number>): number {
  return Object.entries(conv).reduce((a, [k, v]) => a + (HEADLINE.has(k) && !NOT_A_CONVERSION.has(k) ? v : 0), 0);
}

export const addConv = (into: Record<string, number>, from: Record<string, number>) => {
  for (const [k, v] of Object.entries(from)) into[k] = (into[k] ?? 0) + v;
};

/** The typed counts stored for an ad-day (extra keys without the prefix). */
export function typedFrom(extra: Record<string, number> | null | undefined): Record<string, number> {
  const out: Record<string, number> = {};
  for (const [k, v] of Object.entries(extra ?? {})) if (k.startsWith(CONV_PREFIX)) out[k.slice(CONV_PREFIX.length)] = v;
  return out;
}
export const toExtra = (conv: Record<string, number>): Record<string, number> => Object.fromEntries(Object.entries(conv).map(([k, v]) => [CONV_PREFIX + k, v]));
