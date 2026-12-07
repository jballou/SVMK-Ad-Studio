// Turns the rows of any supported export (LinkedIn, YouTube/DV360, Trade Desk) into one shape, whether the file was a
// CSV or an xlsx. Rows arrive one at a time so a 300,000-row export never has to sit in memory as a table.
import { addConv, convKey, headlineTotal } from "./conversions";
import { importMetricsTable, type MetricRow, type SourceAd } from "./csv";

export type ReportPlatform = "linkedin" | "youtube" | "ttd" | "meta" | "reddit";
export type ReportKind = "performance" | "conversions";

export interface Report {
  platform: ReportPlatform;
  kind: ReportKind;
  /** How the report is broken out. Anything but daily is stored apart from the daily numbers, dated the first day of each period. */
  period: Period;
  /** The day the platform generated the report (YYYY-MM-DD) when the file says. Newer reports win over older ones. */
  asOf?: string;
  rows: MetricRow[];
  ads: SourceAd[];
  /** Things worth knowing that don't stop the import. */
  notes: string[];
  /** Why nothing can be imported. */
  error?: string;
}

const pad = (n: number | string) => String(n).padStart(2, "0");

/** ISO date from the formats these exports use: 2026-01-01, 2026/01/01, 1/1/2026, 1/1/26, and Excel serial numbers. */
export function toDay(raw: string): string | null {
  const t = raw.trim();
  let m = /^(\d{4})[-/](\d{1,2})[-/](\d{1,2})/.exec(t);
  if (m) return `${m[1]}-${pad(m[2])}-${pad(m[3])}`;
  m = /^(\d{1,2})\/(\d{1,2})\/(\d{2}|\d{4})(?:\D|$)/.exec(t);
  if (m) return `${m[3].length === 2 ? `20${m[3]}` : m[3]}-${pad(m[1])}-${pad(m[2])}`;
  if (/^\d{5}(\.\d+)?$/.test(t)) return new Date(Date.UTC(1899, 11, 30) + Math.floor(Number(t)) * 86_400_000).toISOString().slice(0, 10);
  return null;
}

const MONTHS = "january february march april may june july august september october november december".split(" ");
/** "Date Generated: December 1, 2026, 5:01 PM" or "12/2/26 3:12 PM" */
function generatedDay(text: string): string | undefined {
  const w = /([A-Za-z]+)\s+(\d{1,2}),\s*(\d{4})/.exec(text);
  if (w && MONTHS.includes(w[1].toLowerCase())) return `${w[3]}-${pad(MONTHS.indexOf(w[1].toLowerCase()) + 1)}-${pad(w[2])}`;
  return toDay(text) ?? undefined;
}

export type Period = "daily" | "weekly" | "monthly" | "quarterly";
export const PERIOD_LABEL: Record<Period, string> = { daily: "Daily", weekly: "Weekly", monthly: "Monthly", quarterly: "Quarterly" };

/** Daily, weekly, monthly or quarterly, judged by the typical gap between the report's dates. */
export function periodOf(days: string[]): Period {
  const d = [...new Set(days)].sort();
  if (d.length < 2) return "daily";
  const gaps = d.slice(1).map((x, i) => Math.round((Date.parse(x) - Date.parse(d[i])) / 86_400_000)).sort((a, b) => a - b);
  const median = gaps[Math.floor(gaps.length / 2)];
  return median <= 3 ? "daily" : median <= 10 ? "weekly" : median <= 45 ? "monthly" : "quarterly";
}

/** Names end in the creative's size or length: `…_DecisionTime082025_15s` or `…_OurFocus082025_160x600`. */
export function creativeKey(name: string): { adName: string; suffix: string; key: string } | null {
  const cut = name.lastIndexOf("_");
  if (cut < 0) return null;
  const suffix = name.slice(cut + 1);
  const rest = name.slice(0, cut);
  const m = /([A-Za-z0-9]*?\d{6})$/.exec(rest.slice(rest.lastIndexOf("_") + 1));
  return m ? { adName: m[1], suffix, key: `${m[1]}_${suffix}` } : null;
}

const cells = (r: string[]) => r.map((c) => c.trim());
const hasAll = (r: string[], ...names: RegExp[]) => names.every((n) => r.some((c) => n.test(c)));
const num = (s: string | undefined) => { const n = Number((s ?? "").replace(/[$,%\s]/g, "")); return Number.isFinite(n) ? n : 0; };

type Profile = "li-perf" | "li-conv" | "yt-perf" | "yt-conv" | "ttd" | "meta-perf" | "reddit-perf";

function profileOf(r: string[]): Profile | null {
  if (hasAll(r, /^conversion name$/i, /^ad id$/i)) return "li-conv";
  if (hasAll(r, /^youtube ad$/i, /^insertion order$/i)) return "yt-perf";
  if (hasAll(r, /^placement$/i, /^activity$/i, /^total conversions$/i)) return "yt-conv";
  if (hasAll(r, /^creative$/i, /^ad group$/i, /^advertiser cost/i)) return "ttd";
  // Reddit Ads: "Ad Group Name" with eCPM and "Amount Spent (USD)".
  if (hasAll(r, /^ad group name$/i, /^ecpm$/i, /^amount spent/i)) return "reddit-perf";
  // Meta Ads Manager: "Amount spent (USD)" and "Reporting starts", which would otherwise pass for a LinkedIn export.
  if (hasAll(r, /^amount spent/i, /^reporting starts$/i, /^impressions$/i)) return "meta-perf";
  if (hasAll(r, /^impressions$/i, /^(date|day|reporting starts|start date( \(in utc\))?)$/i, /^(ad[ _]?name|ad|creative[ _]?name|name)$/i)) return "li-perf";
  return null;
}

/** Feed rows in order, then call finish(). Rows are folded into per-ad, per-day totals as they arrive. */
export class ReportBuilder {
  private meta: string[] = [];
  private profile: Profile | null = null;
  private col: Record<string, number> = {};
  private conv: { idx: number; key: string }[] = [];
  private table: string[][] = [];
  private agg = new Map<string, MetricRow & { _name: string }>();
  private ads = new Map<string, SourceAd>();
  private asOf?: string;
  private notes: string[] = [];
  private skippedRows = 0;

  constructor(private fileName = "") {}

  push(raw: string[]): void {
    if (this.profile === null) {
      const r = cells(raw);
      const p = r.length > 3 ? profileOf(r) : null;
      if (!p) {
        if (this.meta.length < 40) this.meta.push(r.filter(Boolean).join(" "));
        return;
      }
      this.profile = p;
      this.setup(r);
      return;
    }
    if (this.profile === "li-perf") return void this.table.push(raw);
    this.accept(raw);
  }

  private setup(h: string[]) {
    const at = (re: RegExp) => h.findIndex((c) => re.test(c));
    const find = (m: Record<string, RegExp>) => { for (const [k, re] of Object.entries(m)) this.col[k] = at(re); };
    for (const line of this.meta) {
      const g = /generated\b[^A-Za-z0-9]*(.*)$/i.exec(line);
      if (g) this.asOf ??= generatedDay(g[1]);
    }
    if (this.profile === "li-perf") { this.table.push(h); return; }
    if (this.profile === "li-conv") find({ day: /^start date/i, name: /^conversion name$/i, type: /^conversion name$/i, id: /^ad id$/i, ad: /^ad name$/i, total: /^conversions$/i, adSet: /^ad set name$/i });
    if (this.profile === "yt-perf") find({ day: /^date$/i, name: /^youtube ad$/i, io: /^insertion order$/i, cost: /^revenue|^cost|^advertiser cost/i, imp: /^impressions$/i, clk: /^clicks$/i, done: /^complete views/i });
    if (this.profile === "yt-conv") find({ day: /^date$/i, act: /^activity$/i, io: /insertion order/i, name: /^placement$/i, total: /^total conversions$/i });
    if (this.profile === "meta-perf") {
      find({ day: /^reporting starts$/i, name: /^ad name$/i, id: /^ad id$/i, cost: /^amount spent/i, imp: /^impressions$/i, clk: /^link clicks$/i, adSet: /^ad set name$/i, camp: /^campaign name$/i, status: /^delivery status$/i });
      // The conversions Meta reports for this account, each in its own column (page-view columns are not conversions).
      h.forEach((c, idx) => { if (/^(core free signup|registrations completed|paid signup.*|purchases|leads|mql)$/i.test(c)) this.conv.push({ idx, key: convKey(c) }); });
    }
    if (this.profile === "reddit-perf") {
      find({ day: /^date$/i, name: /^ad name$/i, cost: /^amount spent/i, imp: /^impressions$/i, clk: /^clicks$/i, adSet: /^ad group name$/i, camp: /^campaign name$/i, done: /^watches at 100%$/i });
      // Reddit's own conversion totals: sign-ups, purchases and leads.
      const kinds: [RegExp, string][] = [[/^total sign up conversions$/i, "free_signup"], [/^total purchase conversions$/i, "paid_signup"], [/^total lead conversions$/i, "leads"]];
      h.forEach((c, idx) => { const k = kinds.find(([re]) => re.test(c)); if (k) this.conv.push({ idx, key: k[1] }); });
    }
    if (this.profile === "ttd") {
      find({ name: /^creative$/i, grp: /^ad group$/i, camp: /^campaign$/i, day: /^date$/i, imp: /^impressions$/i, clk: /^clicks$/i, cost: /^advertiser cost/i });
      // Each conversion is reported twice (identity-graph variants that overlap); one variant, so nothing is counted twice.
      h.forEach((c, idx) => {
        const m = /^(.+?) - [a-z0-9]{5,8} - IdentityAlliance - Total Click \+ View Conversions$/.exec(c);
        if (m) this.conv.push({ idx, key: convKey(m[1]) });
      });
      if (this.conv.length) this.notes.push("Conversions use the IdentityAlliance attribution column; the household variant overlaps it and is left out.");
      if (!this.asOf) {
        const f = /(\d{1,2})_(\d{1,2})_(20\d{2})/.exec(this.fileName);
        if (f) this.asOf = `${f[3]}-${pad(f[1])}-${pad(f[2])}`;
      }
    }
    if (!this.asOf) {
      const f = /(\d{1,2})[_/](\d{1,2})[_/](20\d{2})/.exec(this.fileName);
      if (f) this.asOf = `${f[3]}-${pad(f[1])}-${pad(f[2])}`;
    }
  }

  private fold(key: string, name: string, day: string, add: Partial<MetricRow>, conv?: Record<string, number>, src?: Partial<SourceAd>, externalId?: string) {
    const k = `${key}|${day}`;
    let row = this.agg.get(k);
    if (!row) { row = { adName: name, day, spend: 0, impressions: 0, clicks: 0, conversions: 0, _name: name }; if (externalId) row.externalId = externalId; this.agg.set(k, row); }
    row.spend += add.spend ?? 0; row.impressions += add.impressions ?? 0; row.clicks += add.clicks ?? 0;
    if (add.videoCompletions !== undefined) row.videoCompletions = (row.videoCompletions ?? 0) + add.videoCompletions;
    if (conv) { row.conv ??= {}; addConv(row.conv, conv); }
    let a = this.ads.get(key);
    if (!a) { a = { key, name, externalId, impressions: 0, ...src }; this.ads.set(key, a); }
    a.impressions += add.impressions ?? 0;
    if ((add.impressions ?? 0) > 0) { a.firstDay = !a.firstDay || day < a.firstDay ? day : a.firstDay; a.lastDay = !a.lastDay || day > a.lastDay ? day : a.lastDay; }
  }

  private accept(raw: string[]) {
    const c = this.col, r = raw;
    const day = toDay(r[c.day] ?? "");
    if (!day) { this.skippedRows++; return; } // footer, totals
    if (this.profile === "li-conv") {
      const id = (r[c.id] ?? "").trim(); const name = (r[c.ad] ?? "").trim() || id;
      if (!id && !name) return;
      const n = num(r[c.total]);
      if (!n) return;
      this.fold(id || name, name, day, {}, { [convKey(r[c.name] ?? "")]: n }, { adSet: (r[c.adSet] ?? "").trim() || undefined }, id || undefined);
    } else if (this.profile === "yt-perf" || this.profile === "ttd") {
      const full = (r[c.name] ?? "").trim();
      const ck = creativeKey(full);
      if (!ck) { this.skippedRows++; return; }
      const conv: Record<string, number> = {};
      for (const { idx, key } of this.conv) { const v = num(r[idx]); if (v) conv[key] = (conv[key] ?? 0) + v; }
      this.fold(ck.key, ck.key, day, { spend: num(r[c.cost]), impressions: num(r[c.imp]), clicks: num(r[c.clk]), ...(this.profile === "yt-perf" ? { videoCompletions: num(r[c.done]) } : {}) }, this.profile === "ttd" ? conv : undefined, { adSet: (r[c.io] ?? r[c.camp] ?? "").trim() || undefined, campaign: (r[c.camp] ?? "").trim() || undefined });
    } else if (this.profile === "meta-perf") {
      const id = (r[c.id] ?? "").trim(); const name = (r[c.name] ?? "").trim() || id;
      if (!id && !name) { this.skippedRows++; return; }
      const conv: Record<string, number> = {};
      for (const { idx, key } of this.conv) { const v = num(r[idx]); if (v) conv[key] = (conv[key] ?? 0) + v; }
      const st = (r[c.status] ?? "").trim().toLowerCase();
      this.fold(id || name, name, day, { spend: num(r[c.cost]), impressions: num(r[c.imp]), clicks: num(r[c.clk]) }, conv, { adSet: (r[c.adSet] ?? "").trim() || undefined, campaign: (r[c.camp] ?? "").trim() || undefined, status: st === "active" ? "Active" : st ? "Paused" : undefined }, id || undefined);
    } else if (this.profile === "reddit-perf") {
      const name = (r[c.name] ?? "").trim();
      if (!name) { this.skippedRows++; return; }
      const conv: Record<string, number> = {};
      for (const { idx, key } of this.conv) { const v = num(r[idx]); if (v) conv[key] = (conv[key] ?? 0) + v; }
      this.fold(name, name, day, { spend: num(r[c.cost]), impressions: num(r[c.imp]), clicks: num(r[c.clk]), videoCompletions: num(r[c.done]) }, conv, { adSet: (r[c.adSet] ?? "").trim() || undefined, campaign: (r[c.camp] ?? "").trim() || undefined });
    } else if (this.profile === "yt-conv") {
      const ck = creativeKey((r[c.name] ?? "").trim());
      const n = num(r[c.total]);
      if (!ck || !n) return;
      this.fold(ck.key, ck.key, day, {}, { [convKey(r[c.act] ?? "")]: n }, { adSet: (r[c.io] ?? "").trim() || undefined });
    }
  }

  finish(): Report {
    const fail = (error: string): Report => ({ platform: "linkedin", kind: "performance", period: "daily", rows: [], ads: [], notes: [], error });
    if (!this.profile) return fail("I don't recognize this file. Supported exports: LinkedIn (ad performance and conversion reports), Meta (Ads Manager performance report), Reddit (ad performance export), YouTube/DV360 (metrics and conversion reports) and Trade Desk (Progo performance sheet).");
    const platform: ReportPlatform = this.profile.startsWith("li") ? "linkedin" : this.profile.startsWith("yt") ? "youtube" : this.profile === "meta-perf" ? "meta" : this.profile === "reddit-perf" ? "reddit" : "ttd";
    const kind: ReportKind = this.profile.endsWith("conv") ? "conversions" : "performance";
    let rows: MetricRow[]; let ads: SourceAd[];
    if (this.profile === "li-perf") {
      const csv = importMetricsTable(this.table);
      if (csv.rows.length === 0) return fail(`That file couldn't be read: ${csv.errors[0]?.message ?? "no rows found"}.`);
      rows = csv.rows; ads = csv.ads;
    } else {
      rows = [...this.agg.values()].map(({ _name, ...r }) => {
        void _name;
        if (r.conv) { r.conv = Object.fromEntries(Object.entries(r.conv).map(([k, v]) => [k, Math.round(v)])); r.conversions = headlineTotal(r.conv); }
        r.impressions = Math.round(r.impressions); r.clicks = Math.round(r.clicks);
        if (r.videoCompletions !== undefined) r.videoCompletions = Math.round(r.videoCompletions);
        return r;
      });
      ads = [...this.ads.values()];
    }
    if (kind === "performance") rows = rows.filter((r) => r.spend || r.impressions || r.clicks || r.conversions);
    if (rows.length === 0) return fail(kind === "conversions" ? "No conversions found in this file." : "Every row in this file is zero.");
    const period = periodOf(rows.map((r) => r.day));
    const live = new Set(rows.map((r) => r.externalId ?? r.adName));
    ads = ads.filter((a) => live.has(a.key));
    if (this.skippedRows) this.notes.push(`${this.skippedRows.toLocaleString("en-US")} rows were skipped (totals, footers or names without a concept and month).`);
    if (platform === "linkedin" && kind === "performance") this.notes.push("LinkedIn's Conversions column counts every conversion type. Upload the daily conversion report to split them by type.");
    return { platform, kind, period, asOf: this.asOf, rows, ads, notes: this.notes };
  }
}
