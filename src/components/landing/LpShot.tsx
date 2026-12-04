"use client";

import { useState } from "react";
import { Globe } from "lucide-react";
import { LP_CROP, LP_NAV, LP_VIEW, lpScreenshot } from "@/lib/landing/preview";

/** A landing page's screenshot at full width: the nav bar is cut off the top and the bottom is cropped at a fixed height, never the sides. */
export function LpShot({ url, title, width = 800, className = "" }: { url: string; title: string; width?: number; className?: string }) {
  const [failed, setFailed] = useState(false);
  const shown = { aspectRatio: `${LP_VIEW} / ${LP_CROP - LP_NAV}` };
  if (failed) return <div role="img" aria-label={`${title}, no preview available`} style={shown} className={`grid place-items-center bg-brand-green-200 text-brand-green-500 ${className}`}><Globe aria-hidden className="size-8" /></div>;
  return (
    <div style={shown} className={`overflow-hidden ${className}`}>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={lpScreenshot(url, width)} alt={`Preview of ${title}`} loading="lazy" onError={() => setFailed(true)} style={{ marginTop: `-${(LP_NAV / LP_VIEW) * 100}%` }} className="block w-full" />
    </div>
  );
}
