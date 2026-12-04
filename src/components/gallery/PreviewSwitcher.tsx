"use client";

import { useState } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { PlacementPreview } from "@/components/ads/PlacementPreview";
import type { AdRecord } from "@/lib/ads/types";
import { slideList } from "@/lib/ads/media";
import { checkFit } from "@/lib/specs/fit";
import { allPlacements } from "@/lib/specs/platforms";

/** Shows the creative in its platform UI; Meta creatives can be previewed in every Meta placement they fit. */
export function PreviewSwitcher({ ad }: { ad: Pick<AdRecord, "art" | "copy" | "width" | "height" | "placement" | "platform"> & Partial<Pick<AdRecord, "slides" | "imageUrl" | "composition" | "adType">> }) {
  const options = allPlacements().filter((p) => p.platform === ad.platform && (p.key === ad.placement || checkFit(ad.width, ad.height, p).status !== "unsupported"));
  const [placement, setPlacement] = useState(ad.placement);
  // A carousel steps through its slides inside the platform UI.
  const slides = ad.adType === "Carousel" || (ad.slides?.length ?? 0) > 1 ? slideList(ad) : [];
  const [i, setI] = useState(0);
  const step = (d: number) => setI((n) => (n + d + slides.length) % slides.length);
  const shown = slides.length ? { ...ad, imageUrl: slides[i].src } : ad;
  const current = allPlacements().find((p) => p.key === placement);
  const fit = current ? checkFit(ad.width, ad.height, current) : { status: "ok" as const };
  return (
    <div className="space-y-4">
      {options.length > 1 && (
        <div role="group" aria-label="Preview placement" className="flex flex-wrap gap-2">
          {options.map((p) => (
            <button key={p.key} type="button" aria-pressed={p.key === placement} onClick={() => setPlacement(p.key)} className={`rounded-round border px-4 py-0 text-xs font-medium ${p.key === placement ? "border-brand-green-600 bg-brand-green-100 text-brand-green-800" : "border-brand-neutral-250 bg-white text-brand-neutral-750 hover:bg-brand-neutral-100"}`}>{p.label}</button>
          ))}
        </div>
      )}
      <div className="flex justify-center rounded-loose bg-brand-neutral-100 p-4">
        <PlacementPreview ad={shown} placement={placement} />
      </div>
      {slides.length > 1 && (
        <div className="flex items-center justify-center gap-4">
          <button type="button" onClick={() => step(-1)} aria-label="Previous slide" className="btn btn-sm btn-secondary"><ChevronLeft aria-hidden /> Previous</button>
          <span aria-live="polite" className="text-sm font-medium tabular-nums">Carousel slide {slides[i].label} <span className="font-normal text-muted">· {i + 1} of {slides.length}</span></span>
          <button type="button" onClick={() => step(1)} aria-label="Next slide" className="btn btn-sm btn-secondary">Next <ChevronRight aria-hidden /></button>
        </div>
      )}
      {fit.status === "cropped" && <p className="text-xs text-brand-orange-600">{fit.note}. Keep key content centered.</p>}
      {current?.verifiedOn === null && <p className="text-xs text-brand-neutral-650">Placement spec not yet verified against the platform&apos;s current docs.</p>}
    </div>
  );
}
