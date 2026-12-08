// Reads the tabs of the manual "Paid Marketing | Creative DAM" sheet (exported as CSV) into Ad Studio records:
// the Ad Repository (joined to "For Thumbnail Previews" for Drive file IDs), the Landing Page Repository and the campaign calendar.
import { DEFAULT_TAXONOMY } from "@/lib/settings";

export type Sheet = "ads" | "thumbs" | "landing" | "calendar" | "index";
export type Obj = Record<string, string>;

const key = (h: string) => h.trim().toLowerCase();

/** Header row -> one object per data row. The first of two same-named columns wins. */
export function toObjects(table: string[][]): { headers: string[]; rows: Obj[] } {
  const at = table.findIndex((r) => r.filter((c) => c.trim()).length >= 3);
  if (at < 0) return { headers: [], rows: [] };
  const headers = table[at].map((h) => h.trim());
  const rows = table.slice(at + 1).map((r) => {
    const o: Obj = {};
    headers.forEach((h, i) => { if (h && !(h in o)) o[h] = (r[i] ?? "").trim(); });
    return o;
  });
  return { headers, rows: rows.filter((o) => Object.values(o).some(Boolean)) };
}

export function detectSheet(headers: string[]): Sheet | null {
  const has = (n: string) => headers.some((h) => key(h) === n);
  if (has("creativename") && has("file name")) return "ads";
  if (has("file id") && has("file name clean")) return "thumbs";
  if (has("page intent") && has("url")) return "landing";
  if (has("launch") && has("campaign") && has("total ads")) return "calendar";
  if (has("campaign name") && has("ads") && has("funnels")) return "index";
  return null;
}

const get = (o: Obj, name: string) => o[Object.keys(o).find((k) => key(k) === key(name)) ?? ""] ?? "";

/** Pictures go through our own route, which reads Drive with the service account (see /api/drive/[id]). */
export const driveThumb = (id: string) => `/api/drive/${id}`;
export const driveFile = (id: string) => `https://drive.google.com/file/d/${id}/view`;

const stripExt = (s: string) => s.replace(/\.(png|jpe?g|gif|webp|mp4|mov|pdf|svg)$/i, "");

/** File name (without extension, any case) -> Drive file ID. */
export function thumbIndex(rows: Obj[]): Map<string, string> {
  const m = new Map<string, string>();
  for (const r of rows) {
    const id = get(r, "File ID");
    if (!id) continue;
    for (const n of [get(r, "File Name Clean"), stripExt(get(r, "File Name"))]) if (n && !m.has(n.toLowerCase())) m.set(n.toLowerCase(), id);
  }
  return m;
}

const PLATFORMS: Record<string, string> = {
  li: "linkedin", linkedin: "linkedin", meta: "meta", facebook: "meta", fb: "meta", instagram: "meta", ig: "meta",
  display: "display", native: "native", ctv: "ctv", audio: "audio", youtube: "youtube", yt: "youtube", newsletter: "newsletter",
};
export const platformKeyFor = (raw: string) => PLATFORMS[raw.trim().toLowerCase()] ?? (raw.trim().toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "other");

const STATUS: Record<string, "live" | "paused" | "retired" | "draft"> = { live: "live", active: "live", paused: "paused", archived: "retired", retired: "retired", ended: "retired" };

export function stageFor(funnel: string): string | undefined {
  const f = funnel.toLowerCase();
  if (/awareness/.test(f)) return "Awareness";
  if (/re-?engage|remarket|retarget/.test(f)) return "Re-engage";
  if (/consideration|intent|conversion/.test(f)) return "Conversion";
  if (/interest/.test(f)) return "Interest";
  return undefined;
}

function adTypeFor(format: string): string {
  if (/audio|podcast|radio/i.test(format)) return "Audio";
  if (/carousel/i.test(format)) return "Carousel";
  if (/video|motion|gif|animated/i.test(format)) return "Video";
  return "Static";
}

/** `2026-03-04`, `3/4/2026` or `3/4/26` -> ISO date. */
export function parseDate(raw: string): string | undefined {
  const s = raw.trim();
  if (!s) return undefined;
  const iso = /^(\d{4})-(\d{1,2})-(\d{1,2})/.exec(s);
  if (iso) return `${iso[1]}-${iso[2].padStart(2, "0")}-${iso[3].padStart(2, "0")}`;
  const us = /^(\d{1,2})\/(\d{1,2})\/(\d{2,4})$/.exec(s);
  if (us) return `${us[3].length === 2 ? `20${us[3]}` : us[3]}-${us[1].padStart(2, "0")}-${us[2].padStart(2, "0")}`;
  return undefined;
}

export interface DamAd {
  name: string;
  conceptKey: string;
  platform: string;
  width: number;
  height: number;
  adType: string;
  stage?: string;
  geo?: string;
  status: "live" | "paused" | "retired" | "draft";
  launchedAt?: string;
  pausedAt?: string;
  campaign?: string;
  contentTag?: string;
  fileUrl?: string;
  srtUrl?: string;
  driveFileId?: string;
  slides?: { n: number; fileId?: string; url?: string; label?: string }[];
  tags: { persona: string[]; /** Other platforms the same file also runs on (the sheet has a row per platform; the first one is `platform`). */ alsoOn?: string[]; funnel?: string; icp?: string[]; geo?: string[]; ssScs?: string; source: string; /** Length in seconds from the Format cell ("15s Video"), so a report ad named by length can find its file. */ seconds?: number; /** Every length this ad's file runs at in the DAM: the 15s and 30s cuts share one ad name per size, so both are kept here. */ lengths?: number[] };
}

export interface Skipped { name: string; reason: string }

const GEOS = new Set(DEFAULT_TAXONOMY.geos.map((g) => g.toUpperCase()));

/** Ad Repository rows -> ads. Carousel slides (one row each) become one ad; the same ad on two platforms keeps its first row as the ad and lists the others in `alsoOn`. */
export function parseAdRepository(rows: Obj[], files: Map<string, string>): { ads: DamAd[]; skipped: Skipped[] } {
  const byName = new Map<string, DamAd>();
  const skipped: Skipped[] = [];
  for (const r of rows) {
    // An ad deleted in Ad Studio is marked Deleted in the sheet, and stays out.
    if (get(r, "Status").trim().toLowerCase() === "deleted") continue;
    const fileName = get(r, "File Name");
    const adNameCell = get(r, "Ad Name").replace(/\s+/g, "");
    // Nothing is skipped for a missing piece: the creative falls back to the ad name or file name.
    const creative = get(r, "CreativeName").replace(/\s+/g, "") || adNameCell || fileName.replace(/\s+/g, "");
    const label = get(r, "Ad Name") || fileName || creative;
    if (!creative) { if (label) skipped.push({ name: label, reason: "No creative name, ad name or file name" }); continue; }
    const format = get(r, "Format");
    const sizeCell = get(r, "Size");
    const size = /(\d{2,5})\s*x\s*(\d{2,5})/i.exec(sizeCell);
    const ratio = /^(\d{1,2})\s*:\s*(\d{1,2})$/.exec(sizeCell.trim());
    // Without pixels the ad is named by what it has: length ("15s Audio" -> `ListenMatter092026_15s`, as the Trade Desk export names it),
    // aspect ratio ("1:1" -> `_1-1`), or its format (Text), and gets a placeholder cover shaped like its ratio.
    const len = /(\d{1,3})\s*s\b/i.exec(format)?.[1];
    const [rw, rh] = ratio ? [Number(ratio[1]), Number(ratio[2])] : [1, 1];
    const [w, h] = size ? [Number(size[1]), Number(size[2])] : rw >= rh ? [1080, Math.round((1080 * rh) / rw)] : [Math.round((1080 * rw) / rh), 1080];
    const month = get(r, "Month").padStart(2, "0");
    const year = get(r, "Year");
    const base = adNameCell || (/^\d{2}$/.test(month) && /^\d{4}$/.test(year) ? `${creative}${month}${year}` : creative);
    const noSize = [len ? `${len}s` : "", ratio ? `${ratio[1]}-${ratio[2]}` : ""].filter(Boolean).join("_") || format.replace(/[^A-Za-z0-9]+/g, "") || "NoSize";
    const name = `${base}_${size ? `${w}x${h}` : noSize}`;
    // "101GoodCompany102026" -> concept "101GoodCompany" (the same key a LinkedIn export name yields).
    const conceptKey = /^.+\d{6}$/.test(base) ? base.slice(0, -6) : `${get(r, "Content Tag")}${creative}`;
    const id = files.get(fileName.toLowerCase());
    const slideRaw = get(r, "Slide # (Carousel Only)");
    const slideNo = Number(/\d+/.exec(slideRaw)?.[0]) || undefined;
    const platform = platformKeyFor(get(r, "Platform"));

    const existing = byName.get(name);
    if (existing) {
      // The same carousel can run on two platforms (same ad name and size); each slide counts once, from the first platform.
      if (slideNo && existing.platform === platform) (existing.slides ??= []).push({ n: slideNo, fileId: id, label: slideRaw });
      if (platform && platform !== existing.platform) existing.tags.alsoOn = [...new Set([...(existing.tags.alsoOn ?? []), platform])];
      if (len) existing.tags.lengths = [...new Set([...(existing.tags.lengths ?? (existing.tags.seconds ? [existing.tags.seconds] : [])), Number(len)])].sort((a, b) => a - b);
      continue;
    }
    const funnel = get(r, "Funnel");
    const geoRaw = get(r, "Geo").toUpperCase();
    const status = STATUS[get(r, "Status").toLowerCase()] ?? "draft";
    const launched = parseDate(get(r, "Date Launched")) ?? (/^\d{2}$/.test(month) && /^\d{4}$/.test(year) && status !== "draft" ? `${year}-${month}-01` : undefined);
    const srt = get(r, "Link to SRT");
    byName.set(name, {
      name, conceptKey, platform, width: w, height: h,
      adType: adTypeFor(get(r, "Format")), stage: stageFor(funnel), geo: GEOS.has(geoRaw) ? geoRaw : undefined, status,
      launchedAt: launched, pausedAt: parseDate(get(r, "Date Paused")),
      campaign: get(r, "Campaign Name") || undefined, contentTag: get(r, "Content Tag") || undefined,
      fileUrl: id ? driveFile(id) : undefined, srtUrl: /^https?:/.test(srt) ? srt : undefined, driveFileId: id,
      slides: slideNo ? [{ n: slideNo, fileId: id, label: slideRaw }] : undefined,
      tags: {
        persona: [], funnel: funnel || undefined, icp: get(r, "ICP") ? [get(r, "ICP")] : undefined,
        geo: geoRaw ? [geoRaw] : undefined, ssScs: get(r, "SS/SCS") || undefined, source: "dam-sheet", seconds: len ? Number(len) : undefined, lengths: len ? [Number(len)] : undefined,
      },
    });
  }
  const ads = [...byName.values()];
  for (const a of ads) if (a.slides) {
    a.slides.sort((x, y) => x.n - y.n);
    // Slide 1 stands for the carousel.
    const first = a.slides.find((s) => s.fileId);
    if (first?.fileId) { a.driveFileId = first.fileId; a.fileUrl = driveFile(first.fileId); }
  }
  return { ads, skipped };
}

export interface DamLandingPage { url: string; geo?: string; funnel?: string; tier?: string; intent?: string; goal?: string; platform?: string; status: string }

const TIER: Record<string, string> = { t: "Top", tof: "Top", m: "Middle", mof: "Middle", b: "Bottom", bof: "Bottom" };

export function parseLandingPages(rows: Obj[]): DamLandingPage[] {
  const seen = new Map<string, DamLandingPage>();
  for (const r of rows) {
    const url = get(r, "URL");
    if (!/^https?:\/\//i.test(url) || seen.has(url)) continue;
    const platform = get(r, "Platform");
    seen.set(url, {
      url, geo: get(r, "Geo") || get(r, "Geo Filter") || undefined, funnel: get(r, "Funnel") || undefined,
      tier: TIER[get(r, "T/M/BOF").toLowerCase()], intent: get(r, "Page Intent") || undefined, goal: get(r, "Primary Goal") || undefined,
      platform: platform ? platformKeyFor(platform) : undefined, status: (get(r, "Status") || "active").toLowerCase(),
    });
  }
  return [...seen.values()];
}

export interface DamPlan { year: string; launch?: string; campaign: string; channel?: string; platform?: string; funnel?: string; format?: string; ssScs?: string; icp?: string; geo?: string; vendor?: string; notes?: string; variants?: number; totalAds?: number; status?: string }

const num = (s: string) => { const n = Number(s.replace(/,/g, "")); return s && Number.isFinite(n) ? n : undefined; };

/** The calendar lists one row per launch; the lookup tables beside it (Min Ads) are ignored. */
export function parseCalendar(rows: Obj[], year: string): DamPlan[] {
  const seen = new Map<string, DamPlan>();
  for (const r of rows) {
    const campaign = get(r, "Campaign");
    if (!campaign) continue;
    const platform = get(r, "Platform");
    const p: DamPlan = {
      year, launch: get(r, "Launch") || undefined, campaign, channel: get(r, "Channel") || undefined, platform: platform ? platformKeyFor(platform) : undefined,
      funnel: get(r, "Funnel") || undefined, format: get(r, "Format") || undefined, ssScs: get(r, "SS/SCS") || undefined, icp: get(r, "ICP") || undefined,
      geo: get(r, "Geo") || undefined, vendor: get(r, "Ad Vendor") || undefined, notes: get(r, "Launch Notes") || undefined,
      variants: num(get(r, "Ad Variants")), totalAds: num(get(r, "Total Ads")), status: get(r, "Status") || undefined,
    };
    seen.set([p.campaign, p.platform ?? "", p.funnel ?? "", p.geo ?? "", p.format ?? ""].join("|"), p);
  }
  return [...seen.values()];
}

export interface DamIndexRow { campaign: string; ssScs?: string; geo?: string; month?: string; year?: string; funnel?: string; abTest?: string; icp?: string; platforms?: string; format?: string; placement?: string; adNames: string[] }

/** "Name - C1-C3" is carousel cards of "Name"; trailing notes and spacing don't belong to the ad name. */
export const indexAdName = (raw: string) => raw.replace(/\s+-\s+C\d+(\s*-\s*C?\d+)*\s*$/i, "").replace(/\s+/g, "");
/** An ad name with its size suffix removed (Ad Studio names ads `{Ad Name}_{W}x{H}`). */
export const baseAdName = (name: string) => name.replace(/_\d{2,5}x\d{2,5}$/i, "");

/** Campaign Index rows that point at the Ad Repository (other repositories' rows are counted, not imported). */
export function parseCampaignIndex(rows: Obj[]): { rows: DamIndexRow[]; otherTabs: number } {
  const out: DamIndexRow[] = [];
  let otherTabs = 0;
  for (const r of rows) {
    const campaign = get(r, "Campaign Name");
    if (!campaign) continue;
    const tab = get(r, "Tab");
    if (tab && !/ad repository/i.test(tab)) { otherTabs += 1; continue; }
    const adNames = [...new Set(get(r, "Ads").split(/\n+/).map(indexAdName).filter(Boolean))];
    if (!adNames.length) continue;
    const opt = (n: string) => get(r, n).trim() || undefined;
    out.push({ campaign, ssScs: opt("SS/SCS"), geo: opt("Geo"), month: opt("Assets Recieved (Month)") ?? opt("Assets Received (Month)"), year: opt("Assets Received (Year)"), funnel: opt("Funnels"), abTest: opt("A/B Tests"), icp: opt("ICP"), platforms: opt("Platforms/Vendors"), format: opt("Ad Format"), placement: opt("Placement (If necessary)"), adNames });
  }
  return { rows: out, otherTabs };
}
