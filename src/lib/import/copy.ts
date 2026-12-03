import type { Obj } from "./dam";

export interface CopyRow { adName: string; platform: string; copyType: string; carousel?: number; text: string; charLimit?: number; cta?: string; geo?: string; url?: string; campaign?: string }

const num = (s: string | undefined) => { const n = Number(String(s ?? "").replace(/[^\d]/g, "")); return s && n > 0 ? n : undefined; };

/** Copy & LP Repository rows: one row per piece of copy per ad per platform. Rows without an ad name or text are skipped. */
export function parseCopyRepository(rows: Obj[]): CopyRow[] {
  const out: CopyRow[] = [];
  for (const r of rows) {
    const adName = (r["AdName"] ?? "").trim();
    const text = (r["Copy"] ?? "").trim();
    if (!adName || !text) continue;
    out.push({
      adName,
      platform: (r["Platform"] ?? "").trim(),
      copyType: (r["Copy Type"] ?? "").trim(),
      carousel: num(r["Carousel # (If Applicable)"]),
      text,
      charLimit: num(r["Char Limit"]),
      cta: (r["CTA"] ?? "").trim() || undefined,
      geo: (r["Geo"] ?? "").trim() || undefined,
      url: (r["URL"] ?? "").trim() || undefined,
      campaign: (r["CampaignName"] ?? "").trim() || undefined,
    });
  }
  return out;
}

/** The sheet's platform names as the app's platform keys ("Youtube" -> youtube). */
export const copyPlatformKey = (p: string) => p.trim().toLowerCase().replace(/\s+/g, "");

/** An ad name without its size suffix. */
export const stripSize = (name: string) => name.replace(/_\d+x\d+$/i, "");
