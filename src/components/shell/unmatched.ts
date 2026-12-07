"use client";

import { useSyncExternalStore } from "react";

// How many report ads wait in the unmatched queue. Read from /api/unmatched; refresh() after anything that changes it.
let count = 0;
const listeners = new Set<() => void>();
let fetching = false;

export function refreshUnmatched() {
  if (fetching) return;
  fetching = true;
  fetch("/api/unmatched", { cache: "no-store" }).then((r) => (r.ok ? r.json() : { n: 0 })).then((v: { n?: number }) => {
    const n = Number(v.n) || 0;
    if (n !== count) { count = n; listeners.forEach((l) => l()); }
  }).catch(() => {}).finally(() => { fetching = false; });
}

export const useUnmatchedCount = () => useSyncExternalStore((l) => { listeners.add(l); return () => { listeners.delete(l); }; }, () => count, () => 0);
