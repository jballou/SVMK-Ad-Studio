// One-step performance import. The file says which platform ads it has; each is matched to an Ad Studio ad
// (saved link, same name, or same concept + month + size) or created from its name and ad set. Nothing is
// asked unless two answers are possible. When a day already has numbers, the report with the newer generated date
// wins, field by field (performance and conversions are tracked separately), so an old file can never overwrite a newer one.
import { and, eq, gte, inArray, lte, ne, sql } from "drizzle-orm";
import type { Db } from "@/db";
import * as t from "@/db/schema";
import { aiMatch, aiMatchConfigured, aiMatchDrive, candidatesFor, conceptWords } from "@/lib/import/ai-match";
import { driveConfigured, findCreativeFiles, type FoundFile } from "@/lib/import/drive";
import { parseAdSet, parseLinkedInAdName, parseMetaAdName, parseStudioName, sizeForRatio, type ParsedAdName } from "@/lib/import/linkedin";
import { CONV_PREFIX, toExtra, typedFrom } from "@/lib/metrics/conversions";
import type { MetricRow, SourceAd } from "@/lib/metrics/csv";
import { placementsFor, type PlatformKey } from "@/lib/specs/platforms";

export interface ImportDecisions {
  /** For an ad that could be either of several Ad Studio ads: the ad's name, or "__new__" to add it as a new ad. */
  pick?: Record<string, string>;
  /** Add ads that Ad Studio doesn't have yet (named like `{Concept}{MMYYYY}_{size or length}`) instead of skipping them. */
  addMissing?: boolean;
}

export interface ImportInput {
  platform: string;
  rows: MetricRow[];
  ads: SourceAd[];
  decisions?: ImportDecisions;
  /** performance (spend, impressions, clicks) or conversions only. Default performance. */
  kind?: "performance" | "conversions";
  /** Weekly, monthly and quarterly rows (dated the first day of each period) go to the period store instead of the daily one. */
  period?: "daily" | "weekly" | "monthly" | "quarterly";
  /** The day the platform generated the report. Newer wins; defaults to today. */
  asOf?: string;
  /** True when conversions come split by type (every report except LinkedIn's performance export). */
  typed?: boolean;
  /** Ties the chunks of one file together in the import log. */
  batchId?: string;
  fileName?: string;
}

export interface SkippedAd { name: string; reason: string; impressions?: number; addable?: boolean }

export type Conflict = { kind: "ambiguous"; key: string; name: string; options: string[] };

export interface ImportSummary2 {
  platform: string;
  /** Distinct ad-days written. */
  days: number;
  /** Ad-days whose stored numbers came from a newer report, so this file left them alone. */
  keptDays: number;
  /** Ad-days that already had numbers and now have different ones. */
  updatedDays: number;
  kind: "performance" | "conversions";
  period: "daily" | "weekly" | "monthly" | "quarterly";
  conversions: number;
  matched: number;
  created: number;
  /** Ad Studio ad names for what was created (first few). */
  createdNames: string[];
  /** Ads left out, heaviest first (capped at 1,000; `skippedTotal` is the true count). `addable` ones can be added with decisions.addMissing. */
  skipped: SkippedAd[];
  skippedTotal: number;
  /** Ads placed by Gemini because their names didn't match by rule. Their links are saved, so the next file matches without it. */
  aiMatched?: number;
  spend: number;
  impressions: number;
}

export type ImportResult = { status: "done"; summary: ImportSummary2 } | { status: "needs-decisions"; conflicts: Conflict[] };

const chunk = <T,>(a: T[], n: number) => Array.from({ length: Math.ceil(a.length / n) }, (_, i) => a.slice(i * n, i * n + n));
const norm = (conceptKey: string, month: string | undefined, w: number | undefined, h: number | undefined) => `${conceptKey.toLowerCase()}|${month ?? ""}|${w ?? 0}x${h ?? 0}`;
const dayDiff = (a: string, b: string) => Math.round((Date.parse(b) - Date.parse(a)) / 86_400_000);
const same = (a: number, b: number) => Math.abs(a - b) < 0.005;

interface Target { adId: number; name: string }
interface ToCreate { name: string; parsed: ParsedAdName; src: SourceAd; keys: string[]; live: boolean; lastDay?: string }

/** `{Concept}{MMYYYY}_{WxH or 15s}` from a YouTube/Trade Desk export, read the same way Ad Studio names are. */
function parseOtherName(name: string): ParsedAdName | null {
  const m = /^(.+?)(\d{6})_(\d{2,5}x\d{2,5}|\d{1,3}s)$/i.exec(name.trim());
  if (!m) return null;
  const [, conceptKey, month, suffix] = m;
  const size = /^(\d+)x(\d+)$/i.exec(suffix);
  const video = !size;
  return { format: video ? "Video" : "Static", adType: video ? "Video" : "Static", conceptKey, month, width: size ? Number(size[1]) : 1920, height: size ? Number(size[2]) : 1080 };
}

const today = () => new Date().toISOString().slice(0, 10);

export async function runPerformanceImport(db: Db, input: ImportInput): Promise<ImportResult> {
  const { platform, rows, ads: sources } = input;
  const decisions = input.decisions ?? {};
  const kind = input.kind ?? "performance";
  const period = input.period ?? "daily";
  const monthly = period !== "daily";
  const tbl = (monthly ? t.metricsPeriod : t.metricsDaily) as typeof t.metricsDaily;
  const typed = input.typed ?? kind === "conversions";
  const batch = input.batchId ?? crypto.randomUUID();
  const asOf = input.asOf && input.asOf <= today() ? input.asOf : today();
  if (!["linkedin", "youtube", "ttd", "meta", "reddit"].includes(platform)) throw new Error(`There's no automatic reader for ${platform} exports yet.`);

  const existing = await db.select({ id: t.ads.id, name: t.ads.name, platform: t.ads.platform }).from(t.ads);
  const byName = new Map(existing.map((a) => [a.name, a]));
  const links = await db.select().from(t.adAliases).where(eq(t.adAliases.platform, platform));
  const linkOf = new Map(links.map((l) => [l.externalKey, l.adId]));
  const nameOfId = new Map(existing.map((a) => [a.id, a.name]));
  const studio = new Map<string, string[]>();
  for (const a of existing.filter((x) => x.platform === platform)) {
    const p = parseStudioName(a.name);
    if (p) studio.set(norm(p.conceptKey, p.month, p.width, p.height), [...(studio.get(norm(p.conceptKey, p.month, p.width, p.height)) ?? []), a.name]);
  }

  const byConcept = new Map<string, { name: string; w: number; h: number }[]>();
  for (const a of existing.filter((x) => x.platform === platform)) {
    const p = parseStudioName(a.name);
    if (p) { const k = `${p.conceptKey.toLowerCase()}|${p.month}`; byConcept.set(k, [...(byConcept.get(k) ?? []), { name: a.name, w: p.width, h: p.height }]); }
  }
  const aiQueue: { src: SourceAd; entry: SkippedAd }[] = [];
  const skipped: SkippedAd[] = [];
  const conflicts: Conflict[] = [];
  const resolved = new Map<string, Target>(); // source key -> existing ad
  const creates = new Map<string, ToCreate>(); // new ad name -> details
  const approximated = new Set<string>(); // source keys attributed to a concept's main ad because its exact size isn't in Ad Studio

  const addOne = (src: SourceAd, parsed: ParsedAdName) => {
    // Names are unique across platforms; a YouTube and a Trade Desk ad can share one.
    const name = byName.get(src.name) && byName.get(src.name)!.platform !== platform ? `${src.name}_${platform}` : src.name;
    const live = /^active$/i.test(src.status ?? "") || (!src.status && !!src.lastDay && dayDiff(src.lastDay, asOf) <= 7);
    const cur = creates.get(name);
    if (cur) { cur.keys.push(src.key); cur.live ||= live; if (src.lastDay && (!cur.lastDay || src.lastDay > cur.lastDay)) cur.lastDay = src.lastDay; }
    else creates.set(name, { name, parsed, src, keys: [src.key], live, lastDay: src.lastDay });
  };

  for (const src of sources) {
    if (src.kind && /messaging/i.test(src.kind)) { skipped.push({ name: src.name, reason: "Message ad (no image size)" }); continue; }
    const linked = linkOf.get(src.key) ?? (src.externalId ? linkOf.get(src.externalId) : undefined) ?? linkOf.get(src.name);
    if (linked !== undefined && nameOfId.has(linked)) { resolved.set(src.key, { adId: linked, name: nameOfId.get(linked)! }); continue; }
    const exact = byName.get(src.name);
    if (exact && exact.platform === platform) { resolved.set(src.key, { adId: exact.id, name: exact.name }); continue; }

    if (platform === "meta" || platform === "reddit") {
      const label = platform === "meta" ? "Meta" : "Reddit";
      // `FB_In-Feed_{Concept}{MMYYYY}_Design_Static_…`: the concept and month name the ad; Meta's names rarely carry a size, so without one the numbers go to the concept's main ad.
      const mp = parseMetaAdName(src.name);
      const base = mp?.month ? `${mp.conceptKey}${mp.month}`.toLowerCase() : undefined;
      if (mp && base) {
        const fam = existing.filter((a) => a.platform === platform && a.name.toLowerCase().startsWith(`${base}_`)).sort((a, b) => a.name.localeCompare(b.name));
        let pick = mp.width ? fam.find((a) => a.name.toLowerCase() === `${base}_${mp.width}x${mp.height}`) : undefined;
        if (!pick && mp.ratio) pick = fam.find((a) => { const sz = parseStudioName(a.name); return !!sz && Math.abs(Math.log(sz.width / sz.height / mp.ratio!)) < 0.03; });
        if (!pick && fam.length) { pick = fam[0]; approximated.add(src.key); }
        if (pick) { resolved.set(src.key, { adId: pick.id, name: pick.name }); continue; }
      }
      const unnamed = src.name === src.externalId;
      const entry: SkippedAd = { name: src.name, reason: unnamed ? `No name in ${label}, so it can't be placed.` : mp?.month ? `"${mp.conceptKey}${mp.month}" isn't a ${label} ad in Ad Studio yet. Reload the DAM, or add it in Asset management.` : "Name isn't `{Format}_{Concept}{MMYYYY}_…`, so its concept and month can't be read.", impressions: src.impressions };
      skipped.push(entry);
      if (!unnamed) aiQueue.push({ src, entry });
      continue;
    }
    if (platform !== "linkedin") {
      // `{Concept}{MMYYYY}_{size or length}`: the exact size when Ad Studio has it, otherwise the concept's main ad on this platform.
      const cut = src.name.lastIndexOf("_");
      const base = cut > 0 ? src.name.slice(0, cut) : src.name;
      const family = existing.filter((a) => a.platform === platform && (a.name === base || a.name.startsWith(`${base}_`))).sort((a, b) => a.name.localeCompare(b.name));
      const pick = byName.get(`${base}_${src.name.slice(cut + 1)}`) ?? family[0];
      if (pick && pick.platform === platform) { resolved.set(src.key, { adId: pick.id, name: pick.name }); if (!byName.has(`${base}_${src.name.slice(cut + 1)}`)) approximated.add(src.key); continue; }
      const made = parseOtherName(src.name);
      if (made && decisions.addMissing) {
        addOne(src, made);
        continue;
      }
      skipped.push({ name: src.name, reason: `"${base}" isn't a ${platform} ad in Ad Studio yet.${made ? " It can be added from its name." : " Its name isn't `{Concept}{MMYYYY}_{size or length}`, so add it in Asset management."}`, impressions: src.impressions, addable: !!made });
      continue;
    }
    const parsed = parseLinkedInAdName(src.name);
    // A name that gives an aspect ratio (1:1) instead of a size: the ads of this concept and month whose size has that ratio.
    const byRatio = parsed && !parsed.width && parsed.ratio ? (byConcept.get(`${parsed.conceptKey.toLowerCase()}|${parsed.month}`) ?? []).filter((c) => Math.abs(Math.log(c.w / c.h / parsed.ratio!)) < 0.03).map((c) => c.name) : [];
    if (parsed && !parsed.width && parsed.ratio && !byRatio.length) { const sz = sizeForRatio(parsed.ratio, parsed.adType); if (sz) { parsed.width = sz.width; parsed.height = sz.height; } }
    const candidates = parsed ? (parsed.width ? studio.get(norm(parsed.conceptKey, parsed.month, parsed.width, parsed.height)) ?? [] : byRatio) : [];
    const picked = decisions.pick?.[src.key];
    if (candidates.length === 1 && picked === undefined) { const a = byName.get(candidates[0])!; resolved.set(src.key, { adId: a.id, name: a.name }); continue; }
    if (candidates.length > 1 && picked === undefined) { conflicts.push({ kind: "ambiguous", key: src.key, name: src.name, options: candidates }); continue; }
    if (picked && picked !== "__new__" && byName.has(picked)) { const a = byName.get(picked)!; resolved.set(src.key, { adId: a.id, name: a.name }); continue; }
    // A conversions report doesn't create ads, but it still matches the ones Ad Studio has (by name, concept + month + size, or ratio).
    if (kind === "conversions" && !decisions.addMissing) {
      const entry: SkippedAd = { name: src.name, reason: "Not in Ad Studio yet. Upload the performance report for these dates first, or add it from its name.", impressions: src.impressions, addable: !!(parsed?.width && parsed.height) };
      skipped.push(entry);
      if (parsed || !(src.name === src.externalId)) aiQueue.push({ src, entry });
      continue;
    }

    if (!parsed) {
      const unnamed = src.name === src.externalId;
      const entry: SkippedAd = { name: src.name, reason: unnamed ? "No name in the platform, so its format and size can't be read. Name it there and upload again." : "Name isn't in the LI_Format_Concept_Design_Type_WxH shape", impressions: src.impressions };
      skipped.push(entry);
      if (!unnamed) aiQueue.push({ src, entry });
      continue;
    }
    if (!parsed.width || !parsed.height) { const entry: SkippedAd = { name: src.name, reason: "No size in the name", impressions: src.impressions }; skipped.push(entry); aiQueue.push({ src, entry }); continue; }
    if (exact) { skipped.push({ name: src.name, reason: `Name is already used by a ${exact.platform} ad`, impressions: src.impressions }); continue; }
    const cur = creates.get(src.name);
    const live = /^active$/i.test(src.status ?? "");
    if (cur) {
      cur.keys.push(src.key);
      cur.live ||= live;
      if (src.impressions > cur.src.impressions) cur.src = src;
      if (src.lastDay && (!cur.lastDay || src.lastDay > cur.lastDay)) cur.lastDay = src.lastDay;
    } else creates.set(src.name, { name: src.name, parsed, src, keys: [src.key], live, lastDay: src.lastDay });
  }

  // Names the rules couldn't place: have Gemini translate each into Ad Studio's own naming, i.e. say which creative ({Concept}{MMYYYY}) it is.
  // Sizes aren't part of that answer; the size comes from the name when it has one, otherwise the creative's main ad takes the numbers.
  let aiMatched = 0;
  const sizeSuffix = /_\d{2,5}x\d{2,5}$/i;
  const adsOfPlatform = existing.filter((a) => a.platform === platform);
  const placeOnBase = (src: SourceAd, base: string): { id: number; name: string } | undefined => {
    const fam = adsOfPlatform.filter((a) => a.name.toLowerCase().startsWith(`${base.toLowerCase()}_`) && sizeSuffix.test(a.name)).sort((a, b) => a.name.localeCompare(b.name));
    if (!fam.length) return undefined;
    const hint = platform === "meta" || platform === "reddit" ? parseMetaAdName(src.name) : parseLinkedInAdName(src.name);
    let pick = hint?.width ? fam.find((a) => a.name.toLowerCase().endsWith(`_${hint.width}x${hint.height}`)) : undefined;
    if (!pick && hint?.ratio) pick = fam.find((a) => { const sz = parseStudioName(a.name); return !!sz && Math.abs(Math.log(sz.width / sz.height / hint.ratio!)) < 0.03; });
    if (!pick) { pick = fam[0]; approximated.add(src.key); }
    return pick;
  };
  if (aiQueue.length && aiMatchConfigured()) {
    const bases = [...new Set(adsOfPlatform.filter((a) => sizeSuffix.test(a.name)).map((a) => a.name.replace(sizeSuffix, "")))];
    const asks = aiQueue.map((q) => ({ q, candidates: candidatesFor(q.src.name, bases, 40) })).filter((x) => x.candidates.length).slice(0, 120);
    const parts = chunk(asks, 30).slice(0, 4);
    const answers = await Promise.all(parts.map((part) => aiMatch(part.map((x) => ({ name: x.q.src.name, candidates: x.candidates })))));
    parts.forEach((part, pi) => {
      const picks = answers[pi];
      part.forEach((x, i) => {
        const hit = picks[i] ? placeOnBase(x.q.src, picks[i]!) : undefined;
        if (!hit) return;
        resolved.set(x.q.src.key, { adId: hit.id, name: hit.name });
        skipped.splice(skipped.indexOf(x.q.entry), 1);
        aiMatched += 1;
      });
    });
  }

  // Still unplaced: look in Google Drive. First the file names (they follow the naming convention), then what the file really is (its size and length).
  const left = aiQueue.filter((q) => skipped.includes(q.entry));
  if (left.length && aiMatchConfigured() && driveConfigured()) {
    const adsHere = existing.filter((a) => a.platform === platform);
    const filesFor = new Map<string, FoundFile[]>();
    const asks: { q: (typeof left)[number]; files: FoundFile[]; word: string }[] = [];
    const words = [...new Set(left.slice(0, 60).map((q) => conceptWords(q.src.name)[0]).filter((w): w is string => !!w))].slice(0, 12);
    await Promise.all(words.map(async (w) => { try { filesFor.set(w, await Promise.race([findCreativeFiles(w), new Promise<FoundFile[]>((r) => setTimeout(() => r([]), 15_000))])); } catch { filesFor.set(w, []); } }));
    for (const q of left.slice(0, 60)) {
      const word = conceptWords(q.src.name)[0];
      if (!word) continue;
      const month = (platform === "linkedin" ? parseLinkedInAdName(q.src.name)?.month : undefined) ?? /(\d{6})/.exec(q.src.name)?.[1];
      const files = (filesFor.get(word) ?? []).filter((f) => !month || f.name.includes(month)).slice(0, 30);
      if (files.length) asks.push({ q, files, word });
    }
    const dparts = chunk(asks, 20).slice(0, 3);
    const danswers = await Promise.all(dparts.map((part) => aiMatchDrive(part.map((x) => ({ name: x.q.src.name, files: x.files.map((f) => ({ name: f.name, w: f.width, h: f.height, seconds: f.seconds })) })))));
    dparts.forEach((part, pi) => {
      const picks = danswers[pi];
      part.forEach((x, i) => {
        const file = picks[i] === null ? undefined : x.files[picks[i]!];
        if (!file) return;
        // By name: `…_HumansProduct082026_1920x1080` is the ad `HumansProduct082026_1920x1080`.
        const segs = file.name.replace(/\.[A-Za-z0-9]+$/, "").split("_");
        const size = segs[segs.length - 1];
        const base = [...segs].reverse().slice(1).find((sg) => /\d{6}$/.test(sg));
        let hit = base && /^\d{2,5}x\d{2,5}$/i.test(size) ? byName.get(`${base}_${size.toLowerCase()}`) ?? byName.get(`${base}_${size}`) : undefined;
        // By what the file really is: this concept and month, at the file's real size.
        if (!hit && file.width && file.height) {
          const month = /(\d{6})/.exec(file.name)?.[1];
          const found = adsHere.find((a) => { const p = parseStudioName(a.name); return p && p.conceptKey.toLowerCase().endsWith(x.word.toLowerCase()) && (!month || p.month === month) && p.width === file.width && p.height === file.height; });
          if (found) hit = byName.get(found.name);
        }
        if (!hit || hit.platform !== platform) return;
        resolved.set(x.q.src.key, { adId: hit.id, name: hit.name });
        skipped.splice(skipped.indexOf(x.q.entry), 1);
        aiMatched += 1;
      });
    });
  }

  // Which metric rows belong to which source ad.
  const keyOf = (r: MetricRow) => r.externalId ?? r.adName;
  const importable = new Set([...resolved.keys(), ...[...creates.values()].flatMap((c) => c.keys)]);
  const usable = rows.filter((r) => importable.has(keyOf(r)));

  // One total per ad and day (several platform ads or ad groups can map to the same Ad Studio ad).
  type Merged = { spend: number; impressions: number; clicks: number; conversions: number; videoStarts?: number; videoCompletions?: number; conv: Record<string, number>; adId?: number; key: string; day: string };
  const merged = new Map<string, Merged>();
  const idForKey = (key: string) => resolved.get(key)?.adId;
  for (const r of usable) {
    const target = resolved.get(keyOf(r));
    const owner = target ? `id:${target.adId}` : `new:${[...creates.values()].find((c) => c.keys.includes(keyOf(r)))!.name}`;
    const k = `${owner}|${r.day}`;
    const m = merged.get(k) ?? { spend: 0, impressions: 0, clicks: 0, conversions: 0, conv: {}, key: owner, day: r.day, adId: idForKey(keyOf(r)) };
    m.spend += r.spend; m.impressions += r.impressions; m.clicks += r.clicks; m.conversions += r.conversions;
    for (const [t, v] of Object.entries(r.conv ?? {})) m.conv[t] = (m.conv[t] ?? 0) + v;
    if (r.videoStarts !== undefined) m.videoStarts = (m.videoStarts ?? 0) + r.videoStarts;
    if (r.videoCompletions !== undefined) m.videoCompletions = (m.videoCompletions ?? 0) + r.videoCompletions;
    merged.set(k, m);
  }
  const existingIds = [...new Set([...merged.values()].map((m) => m.adId).filter((x): x is number => x !== undefined))];
  const stored = new Map<string, typeof t.metricsDaily.$inferSelect>();
  if (existingIds.length) {
    const days = usable.map((r) => r.day).sort();
    for (const part of chunk(existingIds, 500)) {
      const rowsDb = await db.select().from(tbl).where(and(inArray(tbl.adId, part), ne(tbl.source, "sample"), gte(tbl.day, days[0]), lte(tbl.day, days[days.length - 1]), ...(monthly ? [eq(t.metricsPeriod.period, period)] : [])));
      for (const d of rowsDb) stored.set(`${d.adId}|${d.day}`, d);
    }
  }
  if (conflicts.length) return { status: "needs-decisions", conflicts };

  // ---- Write ----
  const fileStart = usable.map((r) => r.day).sort()[0];
  const placementFor = (w: number, h: number) => {
    const list = placementsFor(platform as PlatformKey);
    return (list.find((p) => p.sizes.some((s) => s.w === w && s.h === h)) ?? list[0])?.key ?? `${platform}-default`;
  };
  const created: Target[] = [];
  const newIdByName = new Map<string, number>();
  let summary: ImportSummary2 | undefined;

  await db.transaction(async (tx) => {
    const list = [...creates.values()];
    if (list.length) {
      const conceptKeys = [...new Set(list.map((c) => c.parsed.conceptKey))];
      for (const part of chunk(conceptKeys, 200)) await tx.insert(t.concepts).values(part.map((k) => ({ conceptKey: k, tags: { persona: [] } }))).onConflictDoNothing();
      const conceptId = new Map((await tx.select({ id: t.concepts.id, key: t.concepts.conceptKey }).from(t.concepts).where(inArray(t.concepts.conceptKey, conceptKeys))).map((c) => [c.key, c.id]));
      const cr = [...new Map(list.map((c) => [`${c.parsed.conceptKey}|${c.parsed.width}|${c.parsed.height}`, c])).values()];
      for (const part of chunk(cr, 200)) {
        await tx.insert(t.creatives).values(part.map((c) => ({ conceptId: conceptId.get(c.parsed.conceptKey)!, figmaNodeId: `import:${platform}:${c.parsed.conceptKey}:${c.parsed.width}x${c.parsed.height}`, width: c.parsed.width!, height: c.parsed.height! }))).onConflictDoNothing();
      }
      const creativeRows = await tx.select().from(t.creatives).where(inArray(t.creatives.conceptId, [...conceptId.values()]));
      const creativeId = new Map(creativeRows.map((c) => [`${c.conceptId}|${c.width}|${c.height}`, c.id]));
      for (const part of chunk(list, 200)) {
        const values = part.map((c) => {
          const set = parseAdSet(c.src.adSet, c.src.objective, c.src.campaign);
          const mm = c.parsed.month;
          const monthStart = mm ? `${mm.slice(2)}-${mm.slice(0, 2)}-01` : undefined;
          let launched = c.src.firstDay;
          // The file only covers a window; an ad already running at its start launched earlier. Its name's month is the best clue.
          if (launched && launched === fileStart && monthStart && monthStart < launched && dayDiff(monthStart, launched) <= 180) launched = monthStart;
          return {
            creativeId: creativeId.get(`${conceptId.get(c.parsed.conceptKey)}|${c.parsed.width}|${c.parsed.height}`)!,
            name: c.name,
            platform,
            placement: placementFor(c.parsed.width!, c.parsed.height!),
            adType: c.parsed.adType,
            stage: set.stage ?? null,
            geo: set.geo ?? null,
            status: (c.live ? "live" : "paused") as "live" | "paused",
            launchedAt: launched ?? null,
            pausedAt: c.live ? null : c.lastDay ?? null,
            tags: { persona: set.personas, funnel: set.funnel, geo: set.geo ? [set.geo] : [], source: `${platform}-import`, platformAdIds: c.keys },
          };
        });
        const out = await tx.insert(t.ads).values(values).onConflictDoNothing().returning({ id: t.ads.id, name: t.ads.name });
        for (const o of out) { newIdByName.set(o.name, o.id); created.push({ adId: o.id, name: o.name }); }
      }
    }

    // Saved links, so the next export matches without a look.
    const allLinks: { platform: string; externalKey: string; adId: number }[] = [];
    for (const [key, target] of resolved) allLinks.push({ platform, externalKey: key, adId: target.adId });
    for (const c of creates.values()) { const id = newIdByName.get(c.name); if (id) for (const k of c.keys) allLinks.push({ platform, externalKey: k, adId: id }); }
    for (const part of chunk(allLinks, 500)) await tx.insert(t.adAliases).values(part).onConflictDoUpdate({ target: [t.adAliases.platform, t.adAliases.externalKey], set: { adId: sql`excluded.ad_id` } });

    // Daily numbers. Performance and conversions are merged separately, and each only replaces what an older report set.
    const idOf = (m: { key: string }) => (m.key.startsWith("id:") ? Number(m.key.slice(3)) : newIdByName.get(m.key.slice(4)));
    const out: (typeof t.metricsDaily.$inferInsert)[] = [];
    let kept = 0, updated = 0;
    for (const m of merged.values()) {
      const adId = idOf(m);
      if (adId === undefined) continue;
      const s = stored.get(`${adId}|${m.day}`);
      const typedStored = Object.keys(s?.extra ?? {}).some((k) => k.startsWith(CONV_PREFIX));
      const perfWins = kind === "performance" && (!s || !s.perfAsOf || asOf >= s.perfAsOf);
      // A report without types (LinkedIn's performance export) only fills the total when nothing typed is stored.
      const convApplies = typed ? true : kind === "performance" && !typedStored;
      const convWins = convApplies && (!s || !s.convAsOf || asOf >= s.convAsOf);
      if (!perfWins && !convWins) { kept++; continue; }
      const extra = { ...(s?.extra ?? {}) };
      if (convWins && typed) { for (const k of Object.keys(extra)) if (k.startsWith(CONV_PREFIX)) delete extra[k]; Object.assign(extra, toExtra(m.conv)); }
      const row: typeof t.metricsDaily.$inferInsert = {
        adId, day: m.day,
        spend: perfWins ? m.spend : s?.spend ?? 0,
        impressions: perfWins ? m.impressions : s?.impressions ?? 0,
        clicks: perfWins ? m.clicks : s?.clicks ?? 0,
        videoStarts: perfWins ? m.videoStarts ?? null : s?.videoStarts ?? null,
        videoCompletions: perfWins ? m.videoCompletions ?? null : s?.videoCompletions ?? null,
        conversions: convWins ? m.conversions : s?.conversions ?? 0,
        extra,
        perfBatch: perfWins ? batch : s?.perfBatch ?? null,
        convBatch: convWins ? batch : s?.convBatch ?? null,
        perfAsOf: perfWins ? asOf : s?.perfAsOf ?? null,
        convAsOf: convWins ? asOf : s?.convAsOf ?? null,
        source: perfWins ? platform : s?.source ?? platform,
        ...(monthly ? { period } : {}),
      } as typeof t.metricsDaily.$inferInsert;
      if (s && (!same(s.spend, row.spend!) || s.impressions !== row.impressions || s.clicks !== row.clicks || s.conversions !== row.conversions || JSON.stringify(typedFrom(s.extra)) !== JSON.stringify(typedFrom(extra)))) updated++;
      out.push(row);
    }
    const touched = [...new Set(out.map((o) => o.adId))];
    if (!monthly) for (const part of chunk(touched, 500)) await tx.delete(tbl).where(and(inArray(tbl.adId, part), eq(tbl.source, "sample")));
    for (const part of chunk(out, 500)) {
      await tx.insert(tbl).values(part).onConflictDoUpdate({
        target: monthly ? [t.metricsPeriod.adId, t.metricsPeriod.period, t.metricsPeriod.day] : [tbl.adId, tbl.day],
        set: { spend: sql`excluded.spend`, impressions: sql`excluded.impressions`, clicks: sql`excluded.clicks`, conversions: sql`excluded.conversions`, videoStarts: sql`excluded.video_starts`, videoCompletions: sql`excluded.video_completions`, extra: sql`excluded.extra`, perfBatch: sql`excluded.perf_batch`, convBatch: sql`excluded.conv_batch`, perfAsOf: sql`excluded.perf_as_of`, convAsOf: sql`excluded.conv_as_of`, source: sql`excluded.source` },
      });
    }
    const matchedIds = new Set([...resolved.values()].map((r) => r.adId));
    summary = {
      platform, kind, period, days: out.length, keptDays: kept, updatedDays: updated, matched: matchedIds.size, created: created.length, createdNames: created.slice(0, 5).map((c) => c.name),
      skipped: [...skipped, ...(approximated.size ? [{ name: `${approximated.size} ${platform} creatives`, reason: "Their exact size isn't in Ad Studio, so their numbers were added to the concept's main ad." }] : [])].sort((a, b) => (b.impressions ?? 0) - (a.impressions ?? 0)).slice(0, 1000),
      skippedTotal: skipped.length,
      aiMatched,
      spend: kind === "performance" ? out.reduce((a, o) => a + (o.spend ?? 0), 0) : 0,
      impressions: kind === "performance" ? out.reduce((a, o) => a + (o.impressions ?? 0), 0) : 0,
      conversions: out.reduce((a, o) => a + (o.conversions ?? 0), 0),
    };
    // Ads placed now leave the unmatched queue; ads still unplaced go in it with their rows, so matching one by hand brings its numbers in.
    const placedKeys = [...resolved.keys(), ...[...creates.values()].flatMap((c) => c.keys)];
    const scope = and(eq(t.unmatchedAds.platform, platform), eq(t.unmatchedAds.kind, kind), eq(t.unmatchedAds.period, period));
    for (const part of chunk(placedKeys, 500)) await tx.delete(t.unmatchedAds).where(and(scope, inArray(t.unmatchedAds.externalKey, part)));
    const skippedBy = new Map(skipped.map((sk) => [sk.name, sk] as const));
    const leftOver = sources.filter((s) => !importable.has(s.key) && skippedBy.has(s.name) && !/messaging/i.test(s.kind ?? ""));
    if (leftOver.length) {
      const before = new Map((await tx.select().from(t.unmatchedAds).where(and(scope, inArray(t.unmatchedAds.externalKey, leftOver.map((s) => s.key))))).map((u) => [u.externalKey, u] as const));
      const queue: (typeof t.unmatchedAds.$inferInsert)[] = [];
      for (const s of leftOver) {
        const mine = rows.filter((r) => keyOf(r) === s.key);
        if (!mine.length) continue;
        const prev = before.get(s.key);
        const all = (prev && prev.batchId === batch ? [...prev.rows, ...mine] : mine) as unknown as MetricRow[];
        queue.push({ platform, externalKey: s.key, name: s.name, kind, period, reason: skippedBy.get(s.name)!.reason, impressions: Math.round(all.reduce((a, r) => a + r.impressions, 0)), spend: all.reduce((a, r) => a + r.spend, 0), asOf, batchId: batch, fileName: input.fileName ?? null, rows: all as unknown as Record<string, unknown>[] });
      }
      for (const part of chunk(queue, 100)) await tx.insert(t.unmatchedAds).values(part).onConflictDoUpdate({ target: [t.unmatchedAds.platform, t.unmatchedAds.externalKey, t.unmatchedAds.kind, t.unmatchedAds.period], set: { name: sql`excluded.name`, reason: sql`excluded.reason`, impressions: sql`excluded.impressions`, spend: sql`excluded.spend`, asOf: sql`excluded.as_of`, batchId: sql`excluded.batch_id`, fileName: sql`excluded.file_name`, rows: sql`excluded.rows`, createdAt: sql`now()` } });
    }
    // The import log: one line per file, added to as each chunk of it arrives.
    await tx.insert(t.importLog).values({
      batchId: batch, platform, kind, period, fileName: input.fileName ?? null, reportDate: asOf,
      days: summary.days, updatedDays: updated, newerKeptDays: kept, adsMatched: matchedIds.size, adsCreated: created.length, adsSkipped: skipped.length,
      spend: summary.spend, impressions: summary.impressions, conversions: summary.conversions,
    }).onConflictDoUpdate({
      target: t.importLog.batchId,
      set: {
        days: sql`${t.importLog.days} + excluded.days`, updatedDays: sql`${t.importLog.updatedDays} + excluded.updated_days`, newerKeptDays: sql`${t.importLog.newerKeptDays} + excluded.newer_kept_days`,
        adsMatched: sql`${t.importLog.adsMatched} + excluded.ads_matched`, adsCreated: sql`${t.importLog.adsCreated} + excluded.ads_created`, adsSkipped: sql`${t.importLog.adsSkipped} + excluded.ads_skipped`,
        spend: sql`${t.importLog.spend} + excluded.spend`, impressions: sql`${t.importLog.impressions} + excluded.impressions`, conversions: sql`${t.importLog.conversions} + excluded.conversions`,
      },
    });
  });
  return { status: "done", summary: summary! };
}

