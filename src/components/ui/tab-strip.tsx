"use client";

import { usePathname } from "next/navigation";
import { Suspense } from "react";
import { UnderlineTabs } from "./underline-tabs";
import { useIsAdmin } from "@/components/auth/me";
import { ClipboardCheck, Database, FolderInput, Activity, Gauge, Ruler, LayoutTemplate, Layers, PlugZap, Tags, Hash, Users, type LucideIcon } from "lucide-react";

const ICONS: Record<string, LucideIcon> = { database: Database, assets: FolderInput, plug: PlugZap, gauge: Gauge, scorecard: ClipboardCheck, template: LayoutTemplate, platforms: Layers, tags: Tags, team: Users, activity: Activity, specs: Ruler, hash: Hash };
export interface StripTab { href: string; label: string; icon: keyof typeof ICONS; adminOnly?: boolean }

function List({ tabs: all, label, pathname }: { tabs: StripTab[]; label: string; pathname: string }) {
  const admin = useIsAdmin();
  const items = all.filter((t) => !t.adminOnly || admin).map((t) => ({ href: t.href, label: t.label, icon: ICONS[t.icon] }));
  return <div className="mb-6"><UnderlineTabs items={items} label={label} pathname={pathname} /></div>;
}

/** Underline tabs: one bar slides under the current tab and resizes to its name. */
export function TabStrip({ tabs, label }: { tabs: StripTab[]; label: string }) {
  return <Suspense fallback={<List tabs={tabs} label={label} pathname="" />}><Current tabs={tabs} label={label} /></Suspense>;
}
function Current({ tabs, label }: { tabs: StripTab[]; label: string }) {
  return <List tabs={tabs} label={label} pathname={usePathname()} />;
}
