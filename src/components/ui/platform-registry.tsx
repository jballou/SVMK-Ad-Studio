"use client";

import { setCustomPlatforms, setSpecOverrides } from "@/lib/specs/platforms";
import type { CustomPlatform } from "@/lib/specs/custom";
import type { SpecOverrides } from "@/lib/specs/overrides";

/**
 * Gives client components the platforms added in Settings and the approved spec refreshes. Render it before them on any
 * server page that has one. Setting during render is intentional: it's idempotent and has to happen before the children read it.
 */
export function PlatformRegistry({ platforms, overrides }: { platforms: CustomPlatform[]; overrides?: SpecOverrides }) {
  setCustomPlatforms(platforms);
  if (overrides) setSpecOverrides(overrides);
  return null;
}
