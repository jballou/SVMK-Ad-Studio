/** The DAM sheet's naming pattern, kept as it is: the same formulas as the Ad Repository tab's File Name and Ad Name columns. */

export const OPTIONS = {
  ssScs: ["SS", "SCS"],
  icp: ["Gen Biz", "Marketer", "HR", "HR&Ops", "B2P", "P2T", "Product"],
  geo: ["US", "Non US", "DE", "FR", "UK"],
  platform: ["LI", "Meta", "TTD", "Reddit", "YT", "PMax", "CTV", "Native", "Affiliates", "Demand Gen"],
  funnel: ["Brand Awareness", "Interest", "Consideration", "Intent", "Upsell", "Education", "P2T", "B2P", "T2E"],
  format: ["Static", "Video", "Carousel", "HTML5", "Text", "Audio"],
  length: ["60s", "30s", "15s", "6s"],
  slide: ["C1", "C2", "C3", "C4", "C5", "C6", "C7", "C8", "C9"],
  month: ["01", "02", "03", "04", "05", "06", "07", "08", "09", "10", "11", "12"],
  year: ["2024", "2025", "2026", "2027", "2028", "2029"],
  status: ["Live", "Archived", "Never used"],
} as const;

/** Full names for the platform codes the sheet uses in file names; the code is what gets saved. */
export const PLATFORM_LABELS: Record<string, string> = { LI: "LinkedIn", Meta: "Meta", TTD: "The Trade Desk", Reddit: "Reddit", YT: "YouTube", PMax: "Performance Max", CTV: "Connected TV", Native: "Native", Affiliates: "Affiliates", "Demand Gen": "Demand Gen" };

export interface AssetFields {
  ssScs: string; icp: string; geo: string; platform: string; funnel: string; format: string;
  contentTag: string; creativeName: string; month: string; year: string; /** Optional day of the month (DD) when the exact launch day is known. */ day?: string; /** Carousel only: how many slides (2 to 9). */ slides?: string; campaign: string; status: string;
}
export interface AssetFile { size: string; slide?: string; link: string; srtLink?: string; /** Carousel entries in the form hold one Drive link per slide; they are expanded into one file per slide before saving. */ slideLinks?: string[] }
export const slideCount = (f: Pick<AssetFields, "format" | "slides">) => { const n = Number(f.slides); return isCarousel(f.format) && Number.isInteger(n) && n >= 2 && n <= OPTIONS.slide.length ? n : 0; };
/** One file per slide for a carousel size; any other format passes through. */
export const expandSlides = (f: Pick<AssetFields, "format" | "slides">, file: AssetFile): AssetFile[] => slideCount(f) ? Array.from({ length: slideCount(f) }, (_, k) => ({ size: file.size, slide: `C${k + 1}`, link: file.slideLinks?.[k] ?? "" })) : [file];

/** Video and audio can carry a length ("15s Video"); the sheet's Format cell is length and kind together. */
export const hasLength = (kind: string) => kind === "Video" || kind === "Audio";
export function splitFormat(format: string): { kind: string; length: string } {
  const m = /^(?:(\d{1,3}s) )?(.*)$/.exec(format.trim());
  return { kind: m?.[2] ?? "", length: m?.[1] ?? "" };
}
export const joinFormat = (kind: string, length: string) => (hasLength(kind) && length ? `${length} ${kind}` : kind);

export const isCarousel = (format: string) => format === "Carousel";
export const isVideo = (format: string) => /video/i.test(format);
export const SIZE = /^\d{2,5}x\d{2,5}$/;
export const CREATIVE = /^[A-Za-z0-9]+$/;

/** {ContentTag}{CreativeName}{MM}{YYYY}, the concept key every size and platform shares. */
export const adName = (f: Pick<AssetFields, "contentTag" | "creativeName" | "month" | "year">) => `${f.contentTag.trim()}${f.creativeName.trim()}${f.month}${f.year}`;

/** {SS/SCS}_{ICP}_{Geo}_{Platform}_{Funnel}_{Format}_{ContentTag}{CreativeName}{MM}{YYYY}[_{Slide}]_{Size} */
export function fileName(f: AssetFields, file: Pick<AssetFile, "size" | "slide">): string {
  return [f.ssScs, f.icp, f.geo, f.platform, f.funnel, f.format, adName(f) + (file.slide ? `_${file.slide}` : ""), file.size.trim().toLowerCase()].join("_");
}

/** Problems with the shared fields, one message each. Empty means ready. */
export function checkFields(f: AssetFields): string[] {
  const out: string[] = [];
  const need = (label: string, v: string, list?: readonly string[]) => { if (!v.trim()) out.push(`${label} is required.`); else if (list && !list.includes(v)) out.push(`${label} isn't one of the options.`); };
  need("SS/SCS", f.ssScs); need("ICP / Audience", f.icp); need("Geo", f.geo);
  // SS/SCS, Geo, Platform and ICP / Audience take new values from the form's "Add new", so they only need to be short and plain.
  for (const [label, v] of [["SS/SCS", f.ssScs], ["Geo", f.geo], ["Platform", f.platform], ["ICP / Audience", f.icp]] as const) if (v.trim() && !/^[A-Za-z0-9][A-Za-z0-9 &/-]{0,19}$/.test(v.trim())) out.push(`${label} can use letters, numbers, spaces, & / - and up to 20 characters.`); need("Platform", f.platform);
  need("Funnel", f.funnel, OPTIONS.funnel); {
    const { kind, length } = splitFormat(f.format);
    need("Format", kind, OPTIONS.format);
    if (length && !hasLength(kind)) out.push("Only video and audio have a length.");
  } need("Month", f.month, OPTIONS.month); need("Year", f.year, OPTIONS.year); need("Status", f.status, OPTIONS.status);
  need("Creative name", f.creativeName);
  if (f.creativeName.trim() && !CREATIVE.test(f.creativeName.trim())) out.push("Creative name can only use letters and numbers, no spaces.");
  if (f.contentTag.trim() && !/^\d+$/.test(f.contentTag.trim())) out.push("Content tag is numbers only.");
  need("Campaign", f.campaign);
  if (isCarousel(f.format) && !slideCount(f)) out.push(`Number of slides must be 2 to ${OPTIONS.slide.length}.`);
  return out;
}

/** Problems with one file row. */
export function checkFile(f: AssetFields, file: AssetFile): string[] {
  const out: string[] = [];
  if (!SIZE.test(file.size.trim().toLowerCase())) out.push("Size must be pixels like 1200x628, not a ratio.");
  if (isCarousel(f.format) && !file.slide) out.push("Pick the slide for a carousel.");
  if (!isCarousel(f.format) && file.slide) out.push("Only carousels have a slide.");
  if (!file.link.trim()) out.push("Add the Drive link to the file.");
  return out;
}
