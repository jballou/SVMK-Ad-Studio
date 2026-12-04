import "server-only";
import { parseCopyRepository, type CopyRow } from "@/lib/import/copy";
import { client } from "@/lib/import/drive";
import { parseDriveId } from "@/lib/import/drive";
import { TAG_TABS, parseTagTab, type ContentTag } from "@/lib/content-tags/parse";
import { parseAdRepository, toObjects, type DamAd, type Obj, type Skipped } from "@/lib/import/dam";

export const DAM_SHEET_ID = process.env.DAM_SHEET_ID ?? "1kZd027NQ1wd3c9V73C9fJZZdKT9PMGjyDitJuT9uXKU";
type Cell = { formattedValue?: string; hyperlink?: string };
export class SheetError extends Error {
  constructor(message: string, public status = 502) { super(message); }
}

/** Cells (text and hyperlink) of some ranges. The CSV export loses the link behind "Link to File"; the API keeps it. */
async function grid(ranges: string[], sheetId = DAM_SHEET_ID): Promise<Record<string, Cell[][]>> {
  const c = await client();
  const qs = [...ranges.map((r) => `ranges=${encodeURIComponent(r)}`), "includeGridData=true", `fields=${encodeURIComponent("sheets(properties.title,data.rowData.values(formattedValue,hyperlink))")}`].join("&");
  try {
    const res = await c.request<{ sheets: { properties: { title: string }; data: { rowData?: { values?: Cell[] }[] }[] }[] }>({ url: `https://sheets.googleapis.com/v4/spreadsheets/${sheetId}?${qs}` });
    return Object.fromEntries(res.data.sheets.map((s) => [s.properties.title, (s.data[0]?.rowData ?? []).map((r) => r.values ?? [])]));
  } catch (e) {
    const status = (e as { response?: { status?: number } }).response?.status;
    if (status === 403) throw new SheetError("Google wouldn't let Ad Studio read the sheet. Reconnect Google under Settings (it now asks for Sheets access too) and make sure you can open the sheet.", 403);
    if (status === 404) throw new SheetError("Couldn't find that sheet.", 404);
    throw e;
  }
}

const toTable = (rows: Cell[][]) => rows.map((r) => r.map((c) => (c.formattedValue ?? "").trim()));

/** Ad Repository + Campaign Index straight from the sheet, with each ad's Drive file taken from its "Link to File" link. */
export async function readDamSheet(sheetId: string = DAM_SHEET_ID): Promise<{ ads: DamAd[]; skipped: Skipped[]; index: Obj[]; copy: CopyRow[] }> {
  const g = await grid(["'Ad Repository'!A1:T5000", "'Campaign Index'!A1:L500", "'Copy & LP Repository'!A1:L3000"], sheetId);
  const repo = g["Ad Repository"] ?? [];
  const header = toTable(repo.slice(0, 1))[0] ?? [];
  const col = (n: string) => header.findIndex((h) => h.toLowerCase() === n.toLowerCase());
  const [fileName, link, srt] = [col("File Name"), col("Link to File"), col("Link to SRT")];
  if (fileName < 0 || link < 0) throw new SheetError("The Ad Repository tab doesn't have File Name and Link to File columns.", 422);
  const files = new Map<string, string>();
  const rows = repo.slice(1).map((r) => {
    const o: Obj = {};
    header.forEach((h, i) => { if (h && !(h in o)) o[h] = (r[i]?.formattedValue ?? "").trim(); });
    const id = r[link]?.hyperlink ? parseDriveId(r[link].hyperlink!) : null;
    const name = (r[fileName]?.formattedValue ?? "").trim().toLowerCase();
    if (id && name && !files.has(name)) files.set(name, id);
    if (srt >= 0 && r[srt]?.hyperlink) o["Link to SRT"] = r[srt].hyperlink!;
    return o;
  }).filter((o) => Object.values(o).some(Boolean));
  const { ads, skipped } = parseAdRepository(rows, files);
  return { ads, skipped, index: toObjects(toTable(g["Campaign Index"] ?? [])).rows, copy: parseCopyRepository(toObjects(toTable(g["Copy & LP Repository"] ?? [])).rows) };
}

/** The messaging sheet's Brand, Product and Feature tabs as content tags. */
export async function readContentTagSheet(sheetId: string): Promise<ContentTag[]> {
  const g = await grid(TAG_TABS.map((t) => `'${t}'!A1:M500`), sheetId);
  const tags = TAG_TABS.flatMap((tab) => parseTagTab(tab, toTable(g[tab] ?? [])));
  if (!tags.length) throw new SheetError("That sheet has no Brand, Product or Feature tabs with a Unique Identifier and Topic column.", 422);
  return tags;
}

/** A sheet's title, which also proves Ad Studio can open it. */
export async function sheetTitle(sheetId: string): Promise<string> {
  const c = await client();
  try {
    const res = await c.request<{ properties: { title: string } }>({ url: `https://sheets.googleapis.com/v4/spreadsheets/${sheetId}?fields=properties.title` });
    return res.data.properties.title;
  } catch (e) {
    const status = (e as { response?: { status?: number } }).response?.status;
    if (status === 403) throw new SheetError("Google wouldn't let Ad Studio open that sheet. Make sure the connected Google account can view it.", 403);
    if (status === 404) throw new SheetError("Couldn't find that sheet.", 404);
    throw e;
  }
}

export interface DamRowInput {
  ssScs: string; icp: string; geo: string; platform: string; funnel: string; format: string; contentTag: string; creativeName: string; slide: string;
  month: string; year: string; size: string; link: string; srtLink: string; campaign: string; status: string;
}

/** Appends one Ad Repository row per file. File Name, Ad Name and the launch/pause dates are the sheet's own formulas, copied from its pattern. */
export async function appendDamRows(rows: DamRowInput[], sheetId: string): Promise<void> {
  if (!rows.length) return;
  const c = await client();
  const id = sheetId;
  const base = `https://sheets.googleapis.com/v4/spreadsheets/${id}`;
  const text = (v: string) => `'${v}`; // keep "01" as text, as the sheet holds it
  try {
    const values = rows.map((r) => [r.ssScs, r.icp, r.geo, r.platform, r.funnel, r.format, r.contentTag, r.creativeName, r.slide, r.month, r.year, r.size].map((v, i) => (i === 8 || i === 9 || i === 10 || i === 11 ? (v ? text(v) : "") : v)));
    const full = rows.map((r, i) => [...values[i], "", "", `=HYPERLINK("${r.link.replace(/"/g, "")}","Link")`, r.srtLink || "NA", r.campaign, r.status, "", ""]);
    const res = await c.request<{ updates: { updatedRange: string } }>({
      url: `${base}/values/${encodeURIComponent("'Ad Repository'!A:T")}:append?valueInputOption=USER_ENTERED&insertDataOption=INSERT_ROWS`,
      method: "POST", data: { values: full },
    });
    const m = /!A(\d+):T(\d+)$/.exec(res.data.updates.updatedRange);
    if (!m) throw new SheetError("Added the rows but couldn't find where they landed to fill in the names.", 502);
    const first = Number(m[1]);
    const data = rows.map((_, i) => {
      const n = first + i;
      return [
        { range: `'Ad Repository'!M${n}:N${n}`, values: [[`=CONCATENATE(A${n}, "_", B${n}, "_", C${n}, "_", D${n}, "_", E${n}, "_", F${n}, "_", IF(G${n}="", "", G${n}), H${n}, J${n}, K${n}, IF(I${n}="", "", "_" & I${n}), IF(L${n}="", "", "_" & L${n}))`, `=CONCATENATE(G${n},H${n},J${n},K${n})`]] },
        { range: `'Ad Repository'!S${n}:T${n}`, values: [[`=INDEX('Creative Updates'!Q:Q,MATCH(N${n}&F${n}&D${n},'Creative Updates'!P:P&'Creative Updates'!N:N&'Creative Updates'!M:M,0))`, `=INDEX('Creative Updates'!R:R,MATCH(N${n}&F${n}&D${n},'Creative Updates'!P:P&'Creative Updates'!N:N&'Creative Updates'!M:M,0))`]] },
      ];
    }).flat();
    await c.request({ url: `${base}/values:batchUpdate`, method: "POST", data: { valueInputOption: "USER_ENTERED", data } });
  } catch (e) {
    if (e instanceof SheetError) throw e;
    const status = (e as { response?: { status?: number } }).response?.status;
    if (status === 403) throw new SheetError("Google wouldn't let Ad Studio edit the DAM sheet. Reconnect Google under Settings (it now asks to edit sheets) and make sure you can edit the sheet.", 403);
    if (status === 404) throw new SheetError("Couldn't find the DAM sheet to add rows to.", 404);
    throw e;
  }
}

/** Sets Status to "Deleted" on the rows of an ad in one DAM. "denied" when Ad Studio can't edit that sheet. */
export async function markDamAdDeleted(sheetId: string, fileName: string): Promise<"marked" | "notfound" | "denied"> {
  const c = await client();
  const base = `https://sheets.googleapis.com/v4/spreadsheets/${sheetId}/values`;
  const letter = (i: number) => String.fromCharCode(65 + i);
  try {
    const head = await c.request<{ values?: string[][] }>({ url: `${base}/${encodeURIComponent("'Ad Repository'!A1:T1")}` });
    const header = (head.data.values?.[0] ?? []).map((h) => h.trim().toLowerCase());
    const [nameAt, statusAt] = [header.indexOf("file name"), header.indexOf("status")];
    if (nameAt < 0 || statusAt < 0) return "notfound";
    const col = await c.request<{ values?: string[][] }>({ url: `${base}/${encodeURIComponent(`'Ad Repository'!${letter(nameAt)}2:${letter(nameAt)}5000`)}` });
    const want = fileName.trim().toLowerCase();
    const rows = (col.data.values ?? []).flatMap((r, i) => ((r[0] ?? "").trim().toLowerCase() === want ? [i + 2] : []));
    if (!rows.length) return "notfound";
    await c.request({ url: `${base}:batchUpdate`, method: "POST", data: { valueInputOption: "USER_ENTERED", data: rows.map((n) => ({ range: `'Ad Repository'!${letter(statusAt)}${n}`, values: [["Deleted"]] })) } });
    return "marked";
  } catch (e) {
    const status = (e as { response?: { status?: number } }).response?.status;
    if (status === 403 || status === 404) return "denied";
    throw e;
  }
}
