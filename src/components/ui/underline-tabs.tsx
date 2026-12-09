"use client";

import Link from "next/link";
import { useEffect, useLayoutEffect, useRef, type ComponentType } from "react";

export interface UnderlineItem { href: string; label: string; icon?: ComponentType<{ className?: string; "aria-hidden"?: boolean }> }

const useIsoLayoutEffect = typeof window === "undefined" ? useEffect : useLayoutEffect;

/**
 * Tabs with one bar under the current tab. The bar slides to the next tab and grows or shrinks to the width of that
 * tab's icon and name (not its padding). The bar is drawn by CSS (.utabs-bar) from the --u-x / --u-w values set here.
 */
export function UnderlineTabs({ items, label, pathname }: { items: UnderlineItem[]; label: string; pathname: string }) {
  const nav = useRef<HTMLElement>(null);

  useIsoLayoutEffect(() => {
    const el = nav.current;
    if (!el) return;
    const place = () => {
      const on = el.querySelector<HTMLElement>('[aria-current="page"] .utabs-label');
      if (!on) { el.style.setProperty("--u-on", "0"); return; }
      const a = el.getBoundingClientRect();
      const b = on.getBoundingClientRect();
      el.style.setProperty("--u-x", `${b.left - a.left + el.scrollLeft}px`);
      el.style.setProperty("--u-w", `${b.width}px`);
      el.style.setProperty("--u-on", "1");
      // Turn the slide on after the first placement so the bar doesn't travel in from the left on load.
      if (!el.dataset.ready) requestAnimationFrame(() => { el.dataset.ready = "1"; });
    };
    place();
    const ro = new ResizeObserver(place);
    ro.observe(el);
    document.fonts?.ready.then(place);
    return () => ro.disconnect();
  }, [pathname, items]);

  return (
    <nav ref={nav} aria-label={label} className="utabs">
      {items.map((t, i) => {
        const active = i === 0 ? pathname === t.href : pathname === t.href || pathname.startsWith(`${t.href}/`);
        const Icon = t.icon;
        return (
          <Link key={t.href} href={t.href} aria-current={active ? "page" : undefined} className="utabs-item">
            <span className="utabs-label">{Icon && <Icon aria-hidden className="size-4" />}{t.label}</span>
          </Link>
        );
      })}
      <span aria-hidden className="utabs-bar" />
    </nav>
  );
}
