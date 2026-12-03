import "server-only";
import { parseCopyRepository, type CopyRow } from "@/lib/import/copy";
import { client } from "@/lib/import/drive";
import { parseDriveId } from "@/lib/import/drive";
import { parseAdRepository, toObjects, type DamAd, type Obj, type Skipped } from "@/lib/import/dam";

export const DAM_SHEET_ID = process.env.DAM_SHEET_ID ?? "1kZd027NQ1wd3c9V73C9fJZZdKT9PMGjyDitJuT9uXKU";
type Cell = { formattedValue?: string; hyperlink?: string };
export class SheetError extends Error {
  constructor(message: string, public status = 502) { super(message); }
}

/** Cells (text and hyperlink) of some ranges. The CSV export loses the link behind "Link to File"; the API keeps it. */
async function grid(ranges: string[]): Promise<Record<string, Cell[][]>> {
  const c = await client();
  const qs = [...ranges.map((r) => `ranges=${encodeURIComponent(r)}`), "includeGridData=true", `fields=${encodeURIComponent("sheets(properties.title,data.rowData.values(formattedValue,hyperlink))")}`].join("&");
  try {
    const res = await c.request<{ sheets: { properties: { title: string }; data: { rowData?: { values?: Cell[] }[] }[] }[] }>({ url: `https://sheets.googleapis.com/v4/spreadsheets/${DAM_SHEET_ID}?${qs}` });
    return Object.fromEntries(res.data.sheets.map((s) => [s.properties.title, (s.data[0]?.rowData ?? []).map((r) => r.values ?? [])]));
  } catch (e) {
    const status = (e as { response?: { status?: number } }).response?.status;
    if (status === 403) throw new SheetError("Google wouldn't let Ad Studio read the sheet. Reconnect Google under Settings (it now asks for Sheets access too) and make sure you can open the sheet.", 403);
    if (status === 404) throw new SheetError("Couldn't find the DAM sheet.", 404);
    throw e;
  }
}

const toTable = (rows: Cell[][]) => rows.map((r) => r.map((c) => (c.formattedValue ?? "").trim()));

/** Ad Repository + Campaign Index straight from the sheet, with each ad's Drive file taken from its "Link to File" link. */
export async function readDamSheet(): Promise<{ ads: DamAd[]; skipped: Skipped[]; index: Obj[]; copy: CopyRow[] }> {
  const g = await grid(["'Ad Repository'!A1:T5000", "'Campaign Index'!A1:L500", "'Copy & LP Repository'!A1:L3000"]);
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
