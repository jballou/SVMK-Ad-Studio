export interface ContentTag {
  /** The number used in ad names (the sheet's Unique Identifier). */
  id: string;
  /** Which tab it came from. */
  source: string;
  category: string;
  topic: string;
  description: string;
  /** "Keywords (Must Use)": words the ad's copy has to include. Comma separated, as in the sheet. */
  keywords: string;
  lp: string;
  /** Brand/Scale, Product, Feature, Use Case... */
  type: string;
  tier: string;
  pillar: string;
  icp: string;
  ssScs: string;
  funnel: string;
  geo: string;
}

/** Tabs of the messaging sheet that hold content tags. Column E is the keywords on all three. */
export const TAG_TABS = ["Brand", "Product", "Feature"] as const;

const norm = (s: string) => s.toLowerCase().replace(/\s+/g, " ").trim();

/** One tab's rows → content tags. The header row is found by its "Unique Identifier" and "Topic" cells (Feature has a blank row above it). */
export function parseTagTab(source: string, rows: string[][]): ContentTag[] {
  const at = rows.slice(0, 5).findIndex((r) => r.some((c) => norm(c) === "unique identifier") && r.some((c) => norm(c) === "topic"));
  if (at < 0) return [];
  const head = rows[at].map(norm);
  const find = (...names: string[]) => head.findIndex((h) => names.some((n) => h === n || h.startsWith(n)));
  const col = {
    id: find("unique identifier"), category: find("category"), topic: find("topic"), description: find("description"),
    // Column E on every tab, whatever its exact heading ("Keywords", "Keywords (Must Use)").
    keywords: head.findIndex((h) => h.startsWith("keyword")),
    lp: find("lp"), type: find("type"), tier: find("message tier", "content tier"), pillar: find("messaging pillar"),
    icp: find("icp"), ssScs: find("ss/scs"), funnel: find("funnel"), geo: find("geo"),
  };
  const out: ContentTag[] = [];
  const seen = new Set<string>();
  for (const r of rows.slice(at + 1)) {
    const get = (i: number) => (i >= 0 ? (r[i] ?? "").replace(/\s+/g, " ").trim() : "");
    const id = get(col.id).replace(/\D/g, "");
    const topic = get(col.topic);
    if (!id || !topic || seen.has(id)) continue;
    seen.add(id);
    out.push({
      id, source, category: get(col.category), topic, description: get(col.description), keywords: get(col.keywords) || get(4),
      lp: get(col.lp), type: get(col.type), tier: get(col.tier), pillar: get(col.pillar), icp: get(col.icp), ssScs: get(col.ssScs), funnel: get(col.funnel), geo: get(col.geo),
    });
  }
  return out;
}

export const keywordList = (t: Pick<ContentTag, "keywords">) => [...new Set(t.keywords.split(/[,;\n]/).map((k) => k.trim()).filter(Boolean))];

/** Live search: every word typed must appear in the number, topic, category, description or keywords. Keywords rank first. */
export function searchTags<T extends ContentTag>(tags: T[], query: string, limit = 12): T[] {
  const words = norm(query).split(" ").filter(Boolean);
  if (!words.length) return tags.slice(0, limit);
  const scored: [number, T][] = [];
  for (const t of tags) {
    const kw = norm(t.keywords), topic = norm(t.topic), rest = norm(`${t.id} ${t.category} ${t.description} ${t.type}`);
    let score = 0;
    let ok = true;
    for (const w of words) {
      if (t.id === w || t.id.startsWith(w)) score += 6;
      else if (kw.includes(w)) score += 4;
      else if (topic.includes(w)) score += 3;
      else if (rest.includes(w)) score += 1;
      else { ok = false; break; }
    }
    if (ok) scored.push([score, t]);
  }
  return scored.sort((a, b) => b[0] - a[0] || Number(a[1].id) - Number(b[1].id)).slice(0, limit).map((s) => s[1]);
}
