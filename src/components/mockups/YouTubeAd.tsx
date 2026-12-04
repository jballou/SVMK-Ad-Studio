import type { ReactNode } from "react";
import { ChevronRight, EllipsisVertical, MessageCircle, Share2, ThumbsUp } from "lucide-react";

export type YouTubeVariant = "feed" | "instream" | "shorts";
const SOURCE = "https://support.google.com/google-ads/answer/17141078";

/** The creative in its own aspect ratio, centered in a black frame of the placement's shape. */
function Framed({ media, ratio, box, className = "" }: { media: ReactNode; ratio: number; box: string; className?: string }) {
  return (
    <div className={`relative flex w-full items-center justify-center overflow-hidden bg-black ${className}`} style={{ aspectRatio: box }}>
      <div className="h-full overflow-hidden" style={{ aspectRatio: `${ratio}` }}>{media}</div>
    </div>
  );
}

const Avatar = ({ brand }: { brand: string }) => <span aria-hidden className="grid size-9 shrink-0 place-items-center rounded-round bg-emerald-700 text-sm font-semibold text-white">{brand[0]}</span>;

/**
 * A YouTube ad in context, following Google's Demand Gen layouts: home feed (long headline up to 90 characters, channel name,
 * muted autoplay), skippable in-stream (headline up to 40, business name, skip button) and Shorts (9:16, sound on).
 * Text shown is what Google says each surface uses; see the support article for the limits.
 */
export function YouTubeAd({ variant, media, ratio, headline, longHeadline, description, cta = "Learn more", brand = "SurveyMonkey" }: { variant: YouTubeVariant; media: ReactNode; ratio: number; headline?: string; longHeadline?: string; description?: string; cta?: string; brand?: string }) {
  const short = (headline || longHeadline || "").slice(0, 40);
  const long = (longHeadline || headline || "").slice(0, 90);

  if (variant === "shorts") {
    return (
      <div className="relative w-[300px] max-w-full overflow-hidden rounded-2xl border border-neutral-300 bg-black text-white" style={{ aspectRatio: "9 / 16" }} aria-label="YouTube Shorts ad preview">
        <div className="absolute inset-0 flex items-center justify-center"><div className="w-full overflow-hidden" style={{ aspectRatio: `${ratio}`, maxHeight: "100%" }}>{media}</div></div>
        <div className="absolute inset-x-0 top-0 flex items-center justify-between bg-gradient-to-b from-black/60 to-transparent p-3 text-xs font-semibold"><span>Shorts</span></div>
        <ul className="absolute bottom-24 right-2 flex flex-col items-center gap-4 text-[11px] drop-shadow-[0_1px_2px_rgba(0,0,0,0.8)]" aria-hidden>
          <li className="flex flex-col items-center gap-1"><ThumbsUp className="size-6" />Like</li>
          <li className="flex flex-col items-center gap-1"><MessageCircle className="size-6" />Chat</li>
          <li className="flex flex-col items-center gap-1"><Share2 className="size-6" />Share</li>
          <li><EllipsisVertical className="size-6" /></li>
        </ul>
        <div className="absolute inset-x-0 bottom-0 space-y-2 bg-gradient-to-t from-black/80 to-transparent p-3">
          <p className="flex items-center gap-2 text-xs"><Avatar brand={brand} /><span className="font-semibold">{brand}</span><span className="rounded bg-white/25 px-1 text-[10px]">Sponsored</span></p>
          {(description || short) && <p className="line-clamp-2 text-xs">{description || short}</p>}
          <span className="block rounded-full bg-white py-2 text-center text-sm font-semibold text-neutral-900">{cta}</span>
        </div>
      </div>
    );
  }

  if (variant === "instream") {
    return (
      <div className="w-full max-w-[640px] overflow-hidden rounded-xl border border-neutral-300 bg-white text-neutral-900" aria-label="YouTube in-stream ad preview">
        <div className="relative">
          <Framed media={media} ratio={ratio} box="16 / 9" />
          <span className="absolute left-3 top-3 rounded bg-black/70 px-2 py-0 text-xs text-white">Ad · 1 of 1 · 0:15</span>
          <span className="absolute bottom-3 right-3 inline-flex items-center gap-1 rounded bg-black/75 px-3 py-1 text-sm font-medium text-white">Skip <ChevronRight className="size-4" aria-hidden /></span>
          <div className="absolute inset-x-0 bottom-0 h-1 bg-white/30"><div className="h-full w-1/3 bg-[#FFCC00]" /></div>
        </div>
        <div className="flex items-center gap-3 p-3">
          <Avatar brand={brand} />
          <div className="min-w-0 flex-1"><p className="truncate text-sm font-semibold">{short}</p><p className="truncate text-xs text-neutral-600"><span className="font-semibold">Ad</span> · {brand}</p></div>
          <span className="shrink-0 rounded-full bg-[#065FD4] px-4 py-2 text-sm font-medium text-white">{cta}</span>
        </div>
      </div>
    );
  }

  return (
    <div className="w-full max-w-[480px] overflow-hidden rounded-xl border border-neutral-300 bg-white text-neutral-900" aria-label="YouTube home feed ad preview">
      <div className="relative">
        <Framed media={media} ratio={ratio} box="16 / 9" />
        <span className="absolute bottom-2 right-2 rounded bg-black/80 px-1 text-xs font-medium text-white">0:15</span>
      </div>
      <div className="flex items-start gap-3 p-3">
        <Avatar brand={brand} />
        <div className="min-w-0 flex-1">
          <p className="line-clamp-2 text-sm font-semibold leading-snug">{long}</p>
          <p className="text-xs text-neutral-600"><span className="rounded bg-neutral-200 px-1 font-semibold text-neutral-800">Sponsored</span> · {brand}</p>
          <span className="mt-2 inline-block rounded-full bg-neutral-100 px-4 py-1 text-sm font-medium text-neutral-900">{cta}</span>
        </div>
        <EllipsisVertical className="size-5 shrink-0 text-neutral-600" aria-hidden />
      </div>
      <span className="sr-only">Source: {SOURCE}</span>
    </div>
  );
}
