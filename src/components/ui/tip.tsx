import type { ReactNode } from "react";

/** A small hover label for a card detail. Hover only: the content it labels keeps its own text for screen readers. */
export function Tip({ label, children, className = "" }: { label: string; children: ReactNode; className?: string }) {
  return (
    <span className={`group/tip relative inline-flex ${className}`}>
      {children}
      <span aria-hidden className="pointer-events-none absolute bottom-full left-1/2 z-20 mb-2 -translate-x-1/2 whitespace-nowrap rounded-tight bg-ink px-2 py-2 text-xs font-normal text-white opacity-0 shadow-lg transition-opacity duration-150 group-hover/tip:opacity-100">{label}</span>
    </span>
  );
}
