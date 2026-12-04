import { decodeExport, detectDelimiter, parseCsv } from "./csv";
import { ReportBuilder, type Report } from "./readers";
import { readXlsx } from "./xlsx";

/** Reads a CSV, TSV or xlsx export into a Report. Runs in the browser, so the server only ever sees per-ad daily totals. */
export async function readReportFile(file: File): Promise<Report> {
  const b = new ReportBuilder(file.name);
  if (/\.xlsx$/i.test(file.name)) await readXlsx(file, (r) => b.push(r));
  else {
    const text = decodeExport(await file.arrayBuffer());
    for (const r of parseCsv(text, detectDelimiter(text))) b.push(r);
  }
  return b.finish();
}
