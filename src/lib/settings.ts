import { DEFAULT_GATE, type LearningGate } from "@/lib/scorecard/score";

export interface Taxonomy {
  personas: string[];
  funnels: string[];
  icps: string[];
  geos: string[];
  offers: string[];
}

export const DEFAULT_TAXONOMY: Taxonomy = {
  personas: ["CX", "Marketing", "EX", "IT", "Enterprise"],
  funnels: ["Awareness", "Interest", "Consideration", "Intent", "B2P", "P2T", "T2E"],
  icps: ["Enterprise", "Mid-market", "SMB"],
  geos: ["US", "UK", "CA", "AU"],
  offers: ["Brand", "Demo", "Free trial", "Report", "Guide", "Webinar"],
};

export const SETTING_KEYS = { gate: "learning_gate", taxonomy: "taxonomy", platforms: "custom_platforms", specOverrides: "spec_overrides", specSources: "spec_sources", videoLibrary: "video_library" } as const;
export { DEFAULT_GATE };
export type { LearningGate };
