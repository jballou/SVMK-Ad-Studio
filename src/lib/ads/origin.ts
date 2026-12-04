import { lpTitle } from "@/lib/landing/links";

/** Where an ad detail page was opened from. It decides the breadcrumb, the sidebar highlight and where Back returns to. */
export type Origin = { kind: "gallery" } | { kind: "video" } | { kind: "landing"; key: string };

/** The gallery filters and layout that ride along in the URL, so a detail page can send you back to the same view. */
export const CARRY_KEYS = ["q", "platform", "media", "status", "persona", "funnel", "sort", "layout"] as const;

/** Only the carried keys, from a page's search params. */
export function carriedQuery(sp: Record<string, string | string[] | undefined>): string {
  const p = new URLSearchParams();
  for (const k of CARRY_KEYS) { const v = Array.isArray(sp[k]) ? sp[k][0] : sp[k]; if (v) p.set(k, v); }
  return p.toString();
}

const withQuery = (path: string, qs: string) => (qs ? `${path}?${qs}` : path);

/** The ad's detail page, inside the gallery the visitor came from. */
export function adPath(origin: Origin, name: string, qs = ""): string {
  const n = encodeURIComponent(name);
  const base = origin.kind === "video" ? `/video-gallery/${n}` : origin.kind === "landing" ? `/landing-gallery/${origin.key}/${n}` : `/gallery/${n}`;
  return withQuery(base, qs);
}

/** Breadcrumb trail back out of an ad detail page: each step returns to that view as it was left. */
export function crumbs(origin: Origin, qs = ""): { label: string; href: string }[] {
  if (origin.kind === "video") return [{ label: "Video Gallery", href: withQuery("/video-gallery", qs) }];
  if (origin.kind === "landing") {
    let title = "Landing page";
    try { title = lpTitle(Buffer.from(origin.key, "base64url").toString()); } catch { /* keep the generic name */ }
    return [{ label: "Landing Pages", href: withQuery("/landing-gallery", qs) }, { label: title, href: withQuery(`/landing-gallery/${origin.key}`, qs) }];
  }
  return [{ label: "Ad gallery", href: withQuery("/gallery", qs) }];
}
