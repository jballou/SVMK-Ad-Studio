import "server-only";
import { generateText, Output } from "ai";
import { createGoogleGenerativeAI } from "@ai-sdk/google";
import { z } from "zod";
import type { Db } from "@/db";
import type { AdRecord } from "@/lib/ads/types";
import { listAdCopy, listCampaignIndex } from "@/lib/db/dam";
import { copyPlatformKey, stripSize } from "@/lib/import/copy";
import { keywordList } from "@/lib/content-tags/parse";
import type { Assessments } from "./infer";

export const assessConfigured = () => !!process.env.GOOGLE_GENERATIVE_AI_API_KEY;

const ALLOWED = (process.env.ASSESS_LP_HOSTS ?? "surveymonkey.com").split(",").map((h) => h.trim().toLowerCase()).filter(Boolean);
const allowed = (u: URL) => u.protocol === "https:" && ALLOWED.some((h) => u.hostname === h || u.hostname.endsWith(`.${h}`));

/** A landing page's visible text, only from SurveyMonkey's own hosts. */
export async function pageText(link: string): Promise<string | null> {
  let url: URL;
  try { url = new URL(link); } catch { return null; }
  if (!allowed(url)) return null;
  try {
    const res = await fetch(url, { signal: AbortSignal.timeout(8000), headers: { "user-agent": "AdStudio/1.0" } });
    if (!res.ok || !allowed(new URL(res.url))) return null;
    const html = await res.text();
    const text = html.replace(/<(script|style|noscript|svg)[\s\S]*?<\/\1>/gi, " ").replace(/<[^>]+>/g, " ").replace(/&nbsp;/g, " ").replace(/&amp;/g, "&").replace(/\s+/g, " ").trim();
    return text.slice(0, 6000) || null;
  } catch { return null; }
}

const verdict = z.object({ pass: z.boolean().nullable().describe("true or false, or null when the information given isn't enough to judge"), reason: z.string().describe("One sentence, under 200 characters, naming the evidence") });
const schema = z.object({ landingPageClear: verdict, ctaMatch: verdict, icpMatch: verdict });

/** Rates the three judgement criteria for one ad from its copy, landing page, ICP and campaign targeting. Null when there is nothing to go on. */
export async function rateAd(db: Db, ad: AdRecord): Promise<Assessments | null> {
  if (!assessConfigured()) return null;
  const sheet = (await listAdCopy(db, stripSize(ad.name))).filter((c) => copyPlatformKey(c.platform) === ad.platform);
  const copyText = sheet.length ? sheet.map((c) => `${c.copyType || "Copy"}: ${c.text}`).join("\n") : [ad.copy?.headline, ad.copy?.intro, ad.copy?.platformHeadline].filter(Boolean).join("\n");
  const cta = sheet.find((c) => c.cta)?.cta ?? ad.copy?.cta ?? "";
  const url = sheet.find((c) => c.url)?.url ?? ad.copy?.landing ?? "";
  if (!copyText.trim() && !cta && !url) return null;
  const page = url ? await pageText(url) : null;
  const camp = ad.campaign ? (await listCampaignIndex(db)).find((r) => r.campaign === ad.campaign) : undefined;
  const context = [
    `Ad: ${ad.name} (${ad.platform}, ${ad.tags.funnel ?? "funnel unknown"})`,
    ad.campaign ? `Campaign: ${ad.campaign}` : "",
    `Audience tags on the ad: ICP ${ad.tags.icp?.join(", ") || "none"}; persona ${ad.tags.persona?.join(", ") || "none"}; geo ${ad.tags.geo?.join(", ") || "none"}`,
    camp ? `Campaign targeting from the DAM's Campaign Index: ICP ${camp.icp ?? "none"}; geo ${camp.geo ?? "none"}; funnel ${camp.funnel ?? "none"}; platforms ${camp.platforms ?? "none"}` : "",
    ad.content ? `Content tag ${ad.content.id}: topic "${ad.content.topic}", must use: ${keywordList(ad.content).join(", ")}` : "",
    `Ad copy:\n${copyText || "(none on file)"}`,
    `Ad call to action: ${cta || "(none on file)"}`,
    `Landing page URL: ${url || "(none on file)"}`,
    `Landing page text:\n${page ?? "(couldn't be read)"}`,
  ].filter(Boolean).join("\n\n");
  const google = createGoogleGenerativeAI({ apiKey: process.env.GOOGLE_GENERATIVE_AI_API_KEY });
  const { output } = await generateText({
    model: google(process.env.GEMINI_MODEL?.trim() || "gemini-flash-latest"),
    messages: [{ role: "user", content: [{ type: "text", text: `You are scoring a paid-media ad for SurveyMonkey. Answer three yes/no questions from the material below. Be strict: pass only when the evidence clearly supports it, and answer null when the material can't settle it (for example the landing page text is missing).

1. landingPageClear: Is the landing page's messaging clear? A first-time visitor can tell within seconds what they get and what to do next.
2. ctaMatch: Does the ad's call to action match the landing page, meaning the page's main action and promise are what the ad's CTA says?
3. icpMatch: Is the ad's messaging specific to its intended ICP/persona, and does its targeting (ICP, geo, funnel from the campaign data) agree with that audience?

${context}` }] }],
    output: Output.object({ schema }),
    maxRetries: 3,
    abortSignal: AbortSignal.timeout(60_000),
  });
  const at = new Date().toISOString();
  const out: Assessments = {};
  for (const k of ["landingPageClear", "ctaMatch", "icpMatch"] as const) {
    const v = output[k];
    if (v.pass !== null) out[k] = { value: v.pass, reason: v.reason.slice(0, 240), source: "ai", at };
  }
  return Object.keys(out).length ? out : null;
}
