"use client";

import { useState } from "react";
import { Globe } from "lucide-react";
import { lpScreenshot } from "@/lib/landing/preview";

/** A landing page's screenshot, cropped from the top; a globe tile when the service can't produce one. */
export function LpShot({ url, title, width = 800, crop = 1000, className = "" }: { url: string; title: string; width?: number; crop?: number; className?: string }) {
  const [failed, setFailed] = useState(false);
  if (failed) return <div role="img" aria-label={`${title}, no preview available`} className={`grid place-items-center bg-brand-green-200 text-brand-green-500 ${className}`}><Globe aria-hidden className="size-8" /></div>;
  // eslint-disable-next-line @next/next/no-img-element
  return <img src={lpScreenshot(url, width, crop)} alt={`Preview of ${title}`} loading="lazy" onError={() => setFailed(true)} className={`object-cover object-top ${className}`} />;
}
