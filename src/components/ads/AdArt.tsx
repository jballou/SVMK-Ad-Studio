import type { AdArtSpec, AdCopy } from "@/lib/ads/types";
import type { Composition } from "@/lib/composition/types";
import { Headphones, ImageOff, TextInitial, type LucideIcon } from "lucide-react";
import { formatKind } from "./badges";
import { AdImage } from "./AdImage";
import { CompositionArt } from "./CompositionArt";

const FALLBACK: AdArtSpec = { bg: "#EDEBE8", fg: "#2F2E2D", accent: "#686764", layout: "left" };

/**
 * Generated stand-in for a Figma creative. Sizes everything from the container (cq units),
 * so it holds up from a 48px thumbnail to a full-size preview.
 */
export function AdArt({ imageUrl, ...restIn }: { art?: AdArtSpec; copy?: Pick<AdCopy, "headline" | "cta">; width: number; height: number; className?: string; showCta?: boolean; composition?: Composition; placementKey?: string; imageUrl?: string; /** An audio ad with no picture shows a headphones tile instead of generated art. */ audio?: boolean; /** What to show in place of a picture: a tile with an icon (see placeholderFor). */ placeholder?: Placeholder; /** Let a real picture set the box's shape (see AdImage). */ adapt?: boolean }) {
  const { audio: _audio, placeholder: _ph, adapt, ...rest } = restIn;
  void _audio; void _ph;
  const ph = restIn.placeholder ?? (restIn.audio ? "audio" : undefined);
  const generated = ph ? <PlaceholderTile kind={ph} width={restIn.width} height={restIn.height} className={restIn.className} /> : <GeneratedArt {...rest} />;
  if (!imageUrl) return generated;
  return <AdImage src={imageUrl} width={rest.width} height={rest.height} label={rest.copy ? `Ad creative, ${rest.width} by ${rest.height}: ${rest.copy.headline}` : `Ad creative, ${rest.width} by ${rest.height}`} fallback={generated} className={rest.className} adapt={adapt} />;
}

function GeneratedArt({ art = FALLBACK, copy, width, height, className = "", showCta = true, composition, placementKey }: { art?: AdArtSpec; copy?: Pick<AdCopy, "headline" | "cta">; width: number; height: number; className?: string; showCta?: boolean; composition?: Composition; placementKey?: string }) {
  if (composition && placementKey) return <CompositionArt composition={composition} art={art} width={width} height={height} placementKey={placementKey} className={className} />;
  const ratio = width / height;
  const banner = ratio > 3;
  const wide = ratio > 1.6 && !banner;
  const headSize = banner ? "30cqh" : wide ? "9cqh" : "6.2cqmin";
  const justify = art.layout === "center" ? "center" : art.layout === "bottom" ? "flex-end" : "center";
  const align = art.layout === "center" ? "center" : "flex-start";
  return (
    <div
      role="img"
      aria-label={copy ? `Ad creative, ${width} by ${height}: ${copy.headline}` : `Ad creative, ${width} by ${height}`}
      className={`relative w-full overflow-hidden ${className}`}
      style={{ aspectRatio: `${width} / ${height}`, background: art.bg, color: art.fg, containerType: "size" }}
    >
      <div
        className="absolute inset-0 flex"
        style={{ flexDirection: banner ? "row" : "column", justifyContent: banner ? "space-between" : justify, alignItems: banner ? "center" : align, gap: "3cqmin", padding: banner ? "0 3cqw" : "7cqmin", textAlign: art.layout === "center" ? "center" : "left" }}
      >
        {!banner && <span style={{ fontSize: "3.2cqmin", fontWeight: 700, letterSpacing: "0.02em", opacity: 0.85 }}>SurveyMonkey</span>}
        {copy && (
          <p style={{ fontSize: headSize, lineHeight: 1.1, fontWeight: 700, margin: 0, maxWidth: banner ? "62cqw" : "100%", fontFamily: "Georgia, 'Times New Roman', serif" }}>{copy.headline}</p>
        )}
        {showCta && copy && (
          <span style={{ fontSize: banner ? "26cqh" : "3.4cqmin", background: art.accent, color: art.bg, padding: banner ? "0.5em 1em" : "0.7em 1.4em", borderRadius: 999, fontWeight: 600, whiteSpace: "nowrap" }}>{copy.cta}</span>
        )}
      </div>
      <div aria-hidden className="absolute -right-[12cqmin] -bottom-[12cqmin] rounded-round" style={{ width: "42cqmin", height: "42cqmin", background: art.accent, opacity: 0.16 }} />
    </div>
  );
}

export type Placeholder = "audio" | "missing" | "text";

const PLACEHOLDER: Record<Placeholder, { Icon: LucideIcon; label: string }> = {
  audio: { Icon: Headphones, label: "Audio ad" },
  missing: { Icon: ImageOff, label: "Picture missing" },
  text: { Icon: TextInitial, label: "Text-only ad" },
};

/**
 * Which stand-in an ad needs when it has no picture: audio ads get headphones, text-only ads a dashed text box,
 * and any other ad whose creative is missing an image-off icon. Ads drawn from a composition need none.
 */
export function placeholderFor(ad: { platform?: string; adType?: string; placement?: string; composition?: unknown; fileMime?: string }): Placeholder | undefined {
  if (formatKind({ platform: ad.platform ?? "", adType: ad.adType, placement: ad.placement ?? "", fileMime: ad.fileMime }) === "Audio") return "audio";
  if (/\btext\b/i.test(`${ad.adType ?? ""} ${ad.placement ?? ""}`)) return "text";
  return ad.composition && ad.placement ? undefined : "missing";
}

/** What an ad shows until it has a picture: an icon on a green tile (headphones for audio, image-off for a missing picture, dashed text for a text-only ad). */
function PlaceholderTile({ kind, width, height, className = "" }: { kind: Placeholder; width: number; height: number; className?: string }) {
  const { Icon, label } = PLACEHOLDER[kind];
  return (
    <div role="img" aria-label={label} className={`relative grid w-full place-items-center overflow-hidden rounded-loose bg-brand-green-200 text-brand-green-500 ${className}`} style={{ aspectRatio: `${width} / ${height}`, containerType: "size" }}>
      <Icon aria-hidden style={{ width: "40cqmin", height: "40cqmin" }} strokeWidth={1.5} />
    </div>
  );
}
