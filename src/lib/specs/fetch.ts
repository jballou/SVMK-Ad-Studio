import "server-only";
import { lookup } from "node:dns/promises";
import { isIP } from "node:net";
import { htmlToText } from "./parse";

const MAX_BYTES = 2_000_000;
const MAX_REDIRECTS = 3;

export class SpecFetchError extends Error {}

function privateAddress(ip: string): boolean {
  if (ip.includes(":")) { const l = ip.toLowerCase(); return l === "::1" || l.startsWith("fc") || l.startsWith("fd") || l.startsWith("fe80") || l.startsWith("::ffff:127.") || l.startsWith("::ffff:10.") || l.startsWith("::ffff:192.168."); }
  const [a, b] = ip.split(".").map(Number);
  return a === 10 || a === 127 || a === 0 || (a === 169 && b === 254) || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) || (a === 100 && b >= 64 && b <= 127);
}

/** Admin-supplied links are fetched from our server, so only public https hosts are allowed (no internal addresses, also after redirects). */
async function assertPublic(raw: string): Promise<URL> {
  let u: URL;
  try { u = new URL(raw); } catch { throw new SpecFetchError("That isn't a valid link."); }
  if (u.protocol !== "https:") throw new SpecFetchError("Links must start with https://.");
  if (u.username || u.password) throw new SpecFetchError("Links can't contain a login.");
  const host = u.hostname;
  if (host === "localhost" || host.endsWith(".local") || host.endsWith(".internal")) throw new SpecFetchError("That address isn't public.");
  const addrs = isIP(host) ? [{ address: host }] : await lookup(host, { all: true }).catch(() => { throw new SpecFetchError(`Couldn't find ${host}.`); });
  if (addrs.some((a) => privateAddress(a.address))) throw new SpecFetchError("That address isn't public.");
  return u;
}

/** Downloads a spec page and returns its text. */
export async function fetchSpecText(link: string): Promise<string> {
  let u = await assertPublic(link);
  for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
    const res = await fetch(u, { redirect: "manual", signal: AbortSignal.timeout(12_000), headers: { "User-Agent": "AdStudioSpecReader/1.0", Accept: "text/html,text/plain;q=0.9,*/*;q=0.5" } }).catch(() => { throw new SpecFetchError(`Couldn't reach ${u.hostname}.`); });
    if (res.status >= 300 && res.status < 400 && res.headers.get("location")) { u = await assertPublic(new URL(res.headers.get("location")!, u).toString()); continue; }
    if (!res.ok) throw new SpecFetchError(`${u.hostname} answered ${res.status}.`);
    const type = res.headers.get("content-type") ?? "";
    if (!/text\/|html|xml|json/i.test(type)) throw new SpecFetchError("That link isn't a web page (PDFs and images can't be read yet).");
    const reader = res.body?.getReader();
    if (!reader) throw new SpecFetchError("The page was empty.");
    const chunks: Uint8Array[] = [];
    let size = 0;
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.length;
      if (size > MAX_BYTES) { await reader.cancel(); break; }
      chunks.push(value);
    }
    const html = new TextDecoder().decode(Buffer.concat(chunks));
    const text = /html|xml/i.test(type) || /^\s*</.test(html) ? htmlToText(html) : html;
    if (text.length < 200) throw new SpecFetchError("The page has almost no readable text. It may load its content with JavaScript, which can't be read; try a print or support-article version of the page.");
    return text;
  }
  throw new SpecFetchError("Too many redirects.");
}
