// Reads an .xlsx in the browser one row at a time. The sheet XML of a 300,000-row export is hundreds of MB, so it is
// inflated in pieces and parsed as it streams instead of being built into one string or a DOM.
import { Unzip, UnzipInflate, strFromU8, unzipSync } from "fflate";

const ENT: Record<string, string> = { "&amp;": "&", "&lt;": "<", "&gt;": ">", "&quot;": '"', "&apos;": "'" };
const unescapeXml = (s: string) => s.replace(/&(amp|lt|gt|quot|apos);|&#(\d+);|&#x([0-9a-f]+);/gi, (m, _n, d, h) => (d ? String.fromCodePoint(+d) : h ? String.fromCodePoint(parseInt(h, 16)) : ENT[m] ?? m));
const col = (ref: string) => { let n = 0; for (const ch of ref) { const c = ch.charCodeAt(0); if (c < 65 || c > 90) break; n = n * 26 + c - 64; } return n; };
const tick = () => new Promise<void>((r) => setTimeout(r, 0));

function sharedStrings(xml: string): string[] {
  const out: string[] = [];
  for (const si of xml.matchAll(/<si>([\s\S]*?)<\/si>|<si\/>/g)) {
    let s = "";
    for (const t of (si[1] ?? "").matchAll(/<t[^>]*>([\s\S]*?)<\/t>/g)) s += t[1];
    out.push(unescapeXml(s));
  }
  return out;
}

function rowOf(xml: string, ss: string[]): string[] {
  const out: string[] = [];
  for (const c of xml.matchAll(/<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)) {
    const attrs = c[1], body = c[2] ?? "";
    const ref = /\br="([A-Z]+)\d+"/.exec(attrs)?.[1];
    const type = /\bt="(\w+)"/.exec(attrs)?.[1];
    const v = /<v>([\s\S]*?)<\/v>/.exec(body)?.[1];
    let val = "";
    if (type === "s" && v !== undefined) val = ss[Number(v)] ?? "";
    else if (type === "inlineStr") { for (const t of body.matchAll(/<t[^>]*>([\s\S]*?)<\/t>/g)) val += unescapeXml(t[1]); }
    else if (v !== undefined) val = unescapeXml(v);
    if (ref) while (out.length < col(ref) - 1) out.push("");
    out.push(val);
  }
  return out;
}

/** Calls onRow for each row of the first worksheet, in order. */
export async function readXlsx(file: File, onRow: (row: string[]) => void): Promise<void> {
  const bytes = new Uint8Array(await file.arrayBuffer());
  // Only the small shared-strings part is inflated here; the big sheet is streamed below.
  const small = unzipSync(bytes, { filter: (f) => /sharedStrings\.xml$/.test(f.name) });
  const ssFile = Object.values(small)[0];
  const ss = ssFile ? sharedStrings(strFromU8(ssFile)) : [];

  const sheetName = await new Promise<string>((resolve, reject) => {
    const names: string[] = [];
    const u = new Unzip((f) => { if (/worksheets\/[^/]+\.xml$/.test(f.name)) names.push(f.name); });
    try { u.push(bytes, true); resolve(names.sort()[0]); } catch (e) { reject(e); }
  });
  if (!sheetName) throw new Error("No worksheet found in this xlsx.");

  const decoder = new TextDecoder();
  let tail = "";
  let sinceTick = 0;
  const pending: string[][] = [];
  const u = new Unzip();
  u.register(UnzipInflate);
  u.onfile = (f) => {
    if (f.name !== sheetName) return;
    f.ondata = (err, chunk, final) => {
      if (err) throw err;
      tail += decoder.decode(chunk, { stream: !final });
      let at: number;
      while ((at = tail.indexOf("</row>")) >= 0) {
        const open = tail.lastIndexOf("<row", at);
        if (open >= 0) pending.push(rowOf(tail.slice(open, at), ss));
        tail = tail.slice(at + 6);
      }
    };
    f.start();
  };
  const STEP = 1 << 20;
  for (let i = 0; i < bytes.length; i += STEP) {
    u.push(bytes.subarray(i, Math.min(i + STEP, bytes.length)), i + STEP >= bytes.length);
    for (const r of pending.splice(0)) onRow(r);
    if (++sinceTick % 4 === 0) await tick();
  }
}
