"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Suspense } from "react";
import { useIsAdmin } from "@/components/auth/me";
import { ClipboardCheck, Database, FolderInput, Activity, Gauge, Ruler, LayoutTemplate, Layers, PlugZap, Tags, Hash, Users, type LucideIcon } from "lucide-react";

const ICONS: Record<string, LucideIcon> = { database: Database, assets: FolderInput, plug: PlugZap, gauge: Gauge, scorecard: ClipboardCheck, template: LayoutTemplate, platforms: Layers, tags: Tags, team: Users, activity: Activity, specs: Ruler, hash: Hash };
export interface StripTab { href: string; label: string; icon: keyof typeof ICONS; adminOnly?: boolean }

function List({ tabs: all, label, pathname }: { tabs: StripTab[]; label: string; pathname: string }) {
  const admin = useIsAdmin();
  const tabs = all.filter((t) => !t.adminOnly || admin);
  return (
    <div className="mb-6 border-b border-line"><nav aria-label={label} className="-mb-px flex max-w-full items-end gap-2 overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
      {tabs.map((t, i) => {
        const active = i === 0 ? pathname === t.href : pathname === t.href || pathname.startsWith(`${t.href}/`);
        const Icon = ICONS[t.icon];
        return (
          <Link key={t.href} href={t.href} aria-current={active ? "page" : undefined} className={`flex h-10 shrink-0 items-center gap-2 whitespace-nowrap rounded-t-tight border px-4 text-sm font-medium ${active ? "relative z-10 border-line border-b-0 bg-background text-brand" : "mb-px border-transparent bg-n-150 text-n-700 hover:bg-n-200 hover:text-n-1000"}`}>
            <Icon aria-hidden className="size-4" />{t.label}
          </Link>
        );
      })}
    </nav></div>
  );
}

/** Browser-style tabs, as in the Creative Hub: the active tab joins the page below it, the rest are darker. */
export function TabStrip({ tabs, label }: { tabs: StripTab[]; label: string }) {
  return <Suspense fallback={<List tabs={tabs} label={label} pathname="" />}><Current tabs={tabs} label={label} /></Suspense>;
}
function Current({ tabs, label }: { tabs: StripTab[]; label: string }) {
  return <List tabs={tabs} label={label} pathname={usePathname()} />;
}
