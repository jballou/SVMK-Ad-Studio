export type AdStatus = "draft" | "live" | "paused" | "retired";
export const STATUSES: AdStatus[] = ["draft", "live", "paused", "retired"];

export interface AdRecord {
  id: string;
  name: string; // {ConceptKey}{MMYYYY}_{W}x{H}
  conceptKey: string;
  platform: PlatformKey;
  placement: string;
  width: number;
  height: number;
  status: AdStatus;
  /** Creative Score dimensions. */
  /** Creative intent template (see lib/templates). */
  templateSlug?: string;
  templateName?: string;
  /** Defaults to "Static" when absent. */
  adType?: string;
  stage?: string;
  geo?: string;
  launchedAt?: string; // ISO date
  /** Set when the launch date is on the 1st and nothing shows it is a real day (no daily data starting then), so only the month is known. */
  launchMonthOnly?: boolean;
  pausedAt?: string;
  imageUrl?: string;
  tags: { persona: string[]; funnel?: string; icp?: string[]; geo?: string[]; offer?: string; ssScs?: string; /** Name of the DAM ad a report-created ad was matched to. */ damMatch?: string; /** Set on a report-created ad that no DAM ad matches by name. */ damMissing?: boolean; /** With damMissing: DAM ads look close, so the user is asked to pick one. */ damReview?: boolean; /** Linked to a Drive file by hand, so no DAM match is wanted. */ damLinked?: boolean; /** Where the ad came from: "dam-sheet" or an "-import". */ source?: string };
  campaign?: string;
  /** Finished file (Drive) and captions, with carousel slides in order. */
  fileUrl?: string;
  /** The Drive file the DAM sheet matched to this ad (its video or picture). */
  driveFileId?: string;
  /** The linked file's real MIME type from Drive (video/mp4, image/png, ...), when known. */
  fileMime?: string;
  srtUrl?: string;
  contentTag?: string;
  /** What the ad's content tag means in the messaging library (set when the tag is found there). */
  content?: { id: string; topic: string; type: string; keywords: string };
  slides?: { n: number; fileId?: string; url?: string; label?: string }[];
  copy?: AdCopy;
  /** Words read off the ad's picture, so search finds copy that only exists in the image. */
  copyText?: string;
  art?: AdArtSpec;
  composition?: Composition;
  /** Demo data from the seed; hidden when the Dummy data switch is off. */
  isSample?: boolean;
}

import type { Composition } from "@/lib/composition/types";
import type { PlatformKey } from "@/lib/specs/platforms";

export interface AdCopy {
  headline: string; // in-image headline
  intro: string; // platform intro / primary text
  platformHeadline: string; // headline below the creative
  cta: string;
  landing: string;
}

/** Drives the generated creative placeholder (see AdArt). */
export interface AdArtSpec {
  bg: string;
  fg: string;
  accent: string;
  layout: "left" | "center" | "bottom";
}

export type SortKey = "launched" | "name" | "platform" | "status";
export type ViewMode = "grid" | "gallery" | "list";
