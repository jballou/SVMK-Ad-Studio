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
  pausedAt?: string;
  imageUrl?: string;
  tags: { persona: string[]; funnel?: string; icp?: string[]; geo?: string[]; offer?: string; ssScs?: string };
  campaign?: string;
  /** Finished file (Drive) and captions, with carousel slides in order. */
  fileUrl?: string;
  /** The Drive file the DAM sheet matched to this ad (its video or picture). */
  driveFileId?: string;
  srtUrl?: string;
  contentTag?: string;
  slides?: { n: number; fileId?: string; url?: string; label?: string }[];
  copy?: AdCopy;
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
