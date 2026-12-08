"use client";

import { useEffect, useState } from "react";
import { LogoLoader } from "@/components/ui/logo-loader";

/** A job in progress: the logo animation, what it is doing, and a running clock (the clock keeps counting while the text changes). */
export function Working({ text }: { text: string }) {
  const [secs, setSecs] = useState(0);
  useEffect(() => {
    const t = setInterval(() => setSecs((n) => n + 1), 1000);
    return () => clearInterval(t);
  }, []);
  return <p role="status" className="flex items-center gap-2 text-sm text-brand-neutral-650"><LogoLoader height={24} label="" /> {text} <span className="tabular-nums text-muted">{secs}s</span></p>;
}
