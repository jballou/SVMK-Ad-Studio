import { Chip, type ChipVariant } from "@/components/ui/chip";
import type { AdStatus } from "@/lib/ads/types";
import { BAND_LABEL, type Band } from "@/lib/scorecard/score";
import type { PlatformKey } from "@/lib/specs/platforms";
import { PLATFORM_COLOR, PLATFORM_LABEL } from "@/lib/ui/colors";
import { Dot, ImageOff, TrendingDown, Pause, Archive, FileEdit, Clapperboard, Doghouse, FileImage, GalleryHorizontalEnd, Headphones, MonitorPlay, Tv, type LucideIcon } from "lucide-react";
import type { AdRecord } from "@/lib/ads/types";
import { Tip } from "@/components/ui/tip";

const STATUS: Record<AdStatus, { variant: ChipVariant; label: string }> = {
  live: { variant: "completed", label: "Live" },
  paused: { variant: "pending", label: "Paused" },
  retired: { variant: "information", label: "Retired" },
  draft: { variant: "label", label: "Draft" },
};

export function StatusChip({ status, className }: { status: AdStatus; className?: string }) {
  const s = STATUS[status];
  const icon = status === "paused" ? Pause : status === "retired" ? Archive : status === "draft" ? FileEdit : undefined;
  return (
    <Chip variant={s.variant} icon={icon} chevron={false} className={`!px-2 !py-2 !text-xs [&_svg]:!size-3 ${status === "retired" || status === "draft" ? "!bg-brand-neutral-200" : ""} ${className ?? ""}`}>
      {s.label}
    </Chip>
  );
}

const BAND: Record<Band, ChipVariant> = { "keep-scale": "completed", "monitor-optimize": "information", "optimize-test": "pending", "refresh-pause": "failed" };

export function BandChip({ band, percent, className }: { band: Band; percent: number; className?: string }) {
  return (
    <Chip variant={BAND[band]} className={`!px-2 !py-2 !text-xs [&_svg]:!size-3 ${className ?? ""}`}>
      {percent}% · {BAND_LABEL[band]}
    </Chip>
  );
}

export function TooEarlyChip({ className }: { className?: string }) {
  return <Chip variant="label" icon={Dot} chevron={false} className={`!px-2 !py-2 !text-xs [&_svg]:!size-3 ${className ?? ""}`}>Too early</Chip>;
}

/** A small warning on an ad that was created from a performance report and has no DAM entry. Renders nothing for other ads. */
export function DamMissing({ ad }: { ad: { tags?: { damMissing?: boolean } } }) {
  if (!ad.tags?.damMissing) return null;
  return <Tip label="DAM entry missing: no ad in the DAM sheet matches this name"><span className="inline-flex items-center gap-2 text-xs font-medium text-brand-orange-600"><ImageOff aria-hidden className="size-4" />DAM entry missing</span></Tip>;
}

/** A small warning on an ad with no performance numbers while other ads on its platform have some: its data is probably filed under another name. */
export function DataMissing({ show }: { show: boolean }) {
  if (!show) return null;
  return <Tip label="Data missing: other ads on this platform have performance numbers, but none are linked to this one"><span className="inline-flex items-center gap-2 text-xs font-medium text-brand-orange-600"><TrendingDown aria-hidden className="size-4" />Data missing</span></Tip>;
}

export function NoDataChip({ className }: { className?: string }) {
  return <Chip variant="label" icon={Dot} chevron={false} className={`!px-2 !py-2 !text-xs [&_svg]:!size-3 ${className ?? ""}`}>No data available</Chip>;
}

/** The chip for an ad that has no score: "No data available" or "Too early". */
export function UnscoredChip({ state }: { state: "too-early" | "no-data" }) {
  return state === "no-data" ? <NoDataChip /> : <TooEarlyChip />;
}

export function PlatformBadge({ platform }: { platform: PlatformKey }) {
  return (
    <Tip label={`Channel: ${PLATFORM_LABEL[platform] ?? platform}`}>
      <span className="inline-flex items-center gap-2 text-xs font-medium text-brand-neutral-700">
        <span aria-hidden className="size-2 rounded-round" style={{ background: PLATFORM_COLOR[platform] }} />
        {PLATFORM_LABEL[platform] ?? platform}
      </span>
    </Tip>
  );
}

export type FormatKind = "Static" | "Carousel" | "Video" | "CTV" | "Streaming" | "OOH" | "Audio";
const FORMAT_ICON: Record<FormatKind, LucideIcon> = { Static: FileImage, Carousel: GalleryHorizontalEnd, Video: Clapperboard, CTV: Tv, Streaming: MonitorPlay, OOH: Doghouse, Audio: Headphones };

/** What kind of creative an ad is, from its platform and format. Carousels are their own type; YouTube counts as video unless the ad is typed Static. */
export function formatKind(ad: Pick<AdRecord, "platform" | "adType" | "placement"> & { fileMime?: string }): FormatKind {
  const p = `${ad.platform} ${ad.placement}`.toLowerCase();
  if (/ooh|dooh|billboard/.test(p)) return "OOH";
  if (/ctv/.test(p)) return "CTV";
  if (/stream/.test(p)) return "Streaming";
  const t = ad.adType ?? "";
  // The linked file's real type, read from Drive, outranks what the sheet says: a video file is video, an audio file is audio.
  if (ad.fileMime?.startsWith("video/")) return "Video";
  if (ad.fileMime?.startsWith("audio/")) return "Audio";
  if (/audio|podcast|radio/i.test(`${ad.platform} ${t}`)) return "Audio";
  if (/carousel/i.test(t)) return "Carousel";
  if (/video/i.test(t) && !ad.fileMime?.startsWith("image/")) return "Video";
  // YouTube is mostly video, but it has static ads too: only an ad typed Static (or image) isn't video.
  if (ad.platform === "youtube" && !/static|image|display|photo/i.test(t)) return "Video";
  return "Static";
}

export function FormatIcon({ ad }: { ad: Pick<AdRecord, "platform" | "adType" | "placement"> & { fileMime?: string } }) {
  const kind = formatKind(ad);
  const Icon = FORMAT_ICON[kind];
  return <Tip label={`Ad type: ${kind}`} className="text-brand-neutral-650"><Icon aria-hidden className="size-4" /><span className="sr-only">{kind}</span></Tip>;
}

/** Ads that play: video, CTV and streaming (YouTube counts as video). */
export const isVideoAd = (ad: Pick<AdRecord, "platform" | "adType" | "placement"> & { fileMime?: string }) => ["Video", "CTV", "Streaming"].includes(formatKind(ad));

export const MEDIA = ["Static", "Carousel", "Video", "OOH", "Audio"] as const;
export type Media = (typeof MEDIA)[number];
/** The broad media bucket used by the gallery filter: CTV, streaming and YouTube count as Video. */
export function mediaOf(ad: Pick<AdRecord, "platform" | "adType" | "placement"> & { fileMime?: string }): Media {
  if (/audio|podcast|radio/i.test(`${ad.platform} ${ad.adType ?? ""} ${ad.placement}`)) return "Audio";
  const k = formatKind(ad);
  return k === "OOH" ? "OOH" : k === "Static" ? "Static" : k === "Carousel" ? "Carousel" : "Video";
}
