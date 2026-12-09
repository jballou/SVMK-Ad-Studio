import type { Report, ReportRow } from "@/lib/analytics/report";
import { fmtCompact, fmtDate, fmtInt, fmtMoney, fmtPct } from "@/lib/format";

const INK = "0F2E21", GREEN = "089B5E", MUTED = "686764", LINE = "E2DFDA", PAPER = "FEFDFB", TINT = "F5F3F0";
const FONT = "Arial";
const day = (iso: string) => fmtDate(iso, { month: "short", day: "numeric", year: "numeric" });

/** The report as a PowerPoint deck (opens in Google Slides, PowerPoint and Keynote): title, highlights and numbers, CTR trend, breakdowns, top creatives. */
export async function buildReportDeck(report: Report, scope: string, asOf: string) {
  const { default: Pptx } = await import("pptxgenjs");
  const p = new Pptx();
  p.layout = "LAYOUT_WIDE"; // 13.33 x 7.5 in
  p.title = "Creative performance report";
  const foot = `Source: Ad Studio · ${day(report.from)} to ${day(report.to)} · Data through ${day(asOf)}`;
  const slide = (title: string) => {
    const s = p.addSlide();
    s.background = { color: PAPER };
    s.addText(title, { x: 0.6, y: 0.4, w: 12.1, h: 0.7, fontFace: FONT, fontSize: 28, bold: true, color: INK });
    s.addShape("line", { x: 0.6, y: 1.15, w: 12.1, h: 0, line: { color: LINE, width: 1 } });
    s.addText(foot, { x: 0.6, y: 6.95, w: 12.1, h: 0.3, fontFace: FONT, fontSize: 10, color: MUTED });
    return s;
  };

  const cover = p.addSlide();
  cover.background = { color: INK };
  cover.addText("SurveyMonkey Ad Studio", { x: 0.8, y: 1.6, w: 11.5, h: 0.4, fontFace: FONT, fontSize: 14, color: "B0E8C3" });
  cover.addText("Creative performance report", { x: 0.8, y: 2.1, w: 11.5, h: 1.2, fontFace: FONT, fontSize: 44, bold: true, color: "FFFFFF" });
  cover.addText(`${day(report.from)} to ${day(report.to)}`, { x: 0.8, y: 3.4, w: 11.5, h: 0.5, fontFace: FONT, fontSize: 22, color: "FFFFFF" });
  cover.addText(scope, { x: 0.8, y: 4.0, w: 11.5, h: 0.5, fontFace: FONT, fontSize: 16, color: "B0E8C3" });

  const r = report.rates, t = report.totals;
  const summary = slide("Highlights");
  if (report.highlights.length) summary.addText(report.highlights.map((h) => ({ text: h, options: { bullet: true, breakLine: true } })), { x: 0.6, y: 1.35, w: 12.1, h: 2.4, fontFace: FONT, fontSize: 16, color: INK, valign: "top", paraSpaceAfter: 8 });
  const kpis: [string, string][] = [["Spend", fmtMoney(t.spend)], ["Impressions", fmtCompact(t.impressions)], ["Clicks", fmtCompact(t.clicks)], ["CTR", fmtPct(r.ctr)], ["Conversions", fmtInt(t.conversions)], ["Cost per conversion", r.cpa === undefined ? "—" : fmtMoney(r.cpa, 2)], ["Ads with data", `${fmtInt(report.adsWithData)} of ${fmtInt(report.adsInScope)}`], ["CPM", r.cpm === undefined ? "—" : fmtMoney(r.cpm, 2)]];
  kpis.forEach(([label, value], i) => {
    const x = 0.6 + (i % 4) * 3.05, y = 3.95 + Math.floor(i / 4) * 1.3;
    summary.addShape("roundRect", { x, y, w: 2.85, h: 1.15, fill: { color: TINT }, line: { color: LINE, width: 0.75 }, rectRadius: 0.1 });
    summary.addText(label, { x: x + 0.2, y: y + 0.1, w: 2.45, h: 0.35, fontFace: FONT, fontSize: 12, color: MUTED });
    summary.addText(value, { x: x + 0.2, y: y + 0.45, w: 2.45, h: 0.6, fontFace: FONT, fontSize: 24, bold: true, color: INK });
  });

  if (report.weeklyCtr.length > 1) {
    const s = slide("Click-through rate by week");
    s.addChart("line", [{ name: "CTR (%)", labels: report.weeklyCtr.map((w) => fmtDate(w.x, { month: "short", day: "numeric" })), values: report.weeklyCtr.map((w) => Number(w.y.toFixed(3))) }], { x: 0.6, y: 1.4, w: 12.1, h: 5.3, chartColors: [GREEN], lineSize: 3, lineDataSymbol: "none", showLegend: false, catAxisLabelFontFace: FONT, valAxisLabelFontFace: FONT, catAxisLabelFontSize: 11, valAxisLabelFontSize: 11, valAxisLabelFormatCode: "0.00", valGridLine: { color: LINE, size: 0.75 } });
  }

  const head = (labels: string[]) => labels.map((text) => ({ text, options: { bold: true, color: INK, fill: { color: TINT }, fontFace: FONT, fontSize: 12, align: (text === labels[0] || text === "Platform" ? "left" : "right") as "left" | "right" } }));
  const cell = (text: string, right = true, bold = false) => ({ text, options: { fontFace: FONT, fontSize: 12, color: INK, bold, align: (right ? "right" : "left") as "left" | "right" } });
  const rowsTable = (title: string, first: string, rows: ReportRow[]) => {
    if (!rows.length) return;
    const s = slide(title);
    const body = rows.slice(0, 12).map((x) => [cell(x.label, false, true), cell(fmtInt(x.ads)), cell(fmtMoney(x.totals.spend)), cell(fmtCompact(x.totals.impressions)), cell(fmtPct(x.rates.ctr)), cell(fmtInt(x.totals.conversions)), cell(x.rates.cpa === undefined ? "—" : fmtMoney(x.rates.cpa, 2))]);
    s.addTable([head([first, "Ads", "Spend", "Impr.", "CTR", "Conv.", "Cost / conv."]), ...body], { x: 0.6, y: 1.4, w: 12.1, colW: [3.4, 1, 1.7, 1.5, 1.4, 1.4, 1.7], rowH: 0.42, border: { type: "solid", pt: 0.75, color: LINE } });
  };
  rowsTable("Performance by platform", "Platform", report.byPlatform);
  if (report.byMedia.length > 1) rowsTable("Performance by creative type", "Creative type", report.byMedia);
  if (report.byFunnel.length > 1) rowsTable("Performance by funnel stage", "Funnel stage", report.byFunnel);

  if (report.top.length) {
    const s = slide("Top creatives");
    s.addText("Ranked by conversions, then impressions.", { x: 0.6, y: 1.25, w: 12.1, h: 0.3, fontFace: FONT, fontSize: 12, color: MUTED });
    const body = report.top.map((x) => [cell(x.title, false, true), cell(x.platform, false), cell(x.media, false), cell(fmtMoney(x.totals.spend)), cell(fmtCompact(x.totals.impressions)), cell(fmtPct(x.rates.ctr)), cell(fmtInt(x.totals.conversions))]);
    s.addTable([head(["Creative", "Platform", "Type", "Spend", "Impr.", "CTR", "Conv."]), ...body], { x: 0.6, y: 1.65, w: 12.1, colW: [3.7, 1.9, 1.4, 1.5, 1.3, 1.2, 1.1], rowH: 0.4, border: { type: "solid", pt: 0.75, color: LINE } });
  }
  return p;
}

export const deckName = (report: Report) => `Creative performance report ${report.from} to ${report.to}`;

/** Downloads the deck as a .pptx. */
export async function downloadReportDeck(report: Report, scope: string, asOf: string): Promise<void> {
  const p = await buildReportDeck(report, scope, asOf);
  await p.writeFile({ fileName: `${deckName(report)}.pptx` });
}
