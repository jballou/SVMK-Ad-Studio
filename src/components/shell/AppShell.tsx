"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Suspense, useEffect, useState, type ReactNode } from "react";
import { FileText, LogOut, PanelLeft, Search } from "lucide-react";
import { initials } from "@/lib/auth/session";
import { tint } from "./PresenceBubbles";
import { PresenceBubbles } from "./PresenceBubbles";
import { resetMe, useMe } from "@/components/auth/me";
import { signOut } from "@/app/login/actions";
import { Logo } from "@/components/ui/logo";
import { SegIndicator } from "@/components/ui/seg-indicator";
import { NAV, SETTINGS_ITEM, isActive, type NavItem } from "./nav";
import { DummyToggle } from "@/components/ui/dummy-toggle";
import { refreshUnmatched, useUnmatchedCount } from "./unmatched";

const PREF_KEY = "sidebar-pref-v1";

/** Same row look as Brand Creative Hub: white pill on the active page, a soft wash on hover. */
const row = (active: boolean, collapsed: boolean) =>
  `relative flex h-8 items-center gap-2 rounded-tight text-sm font-medium ${collapsed ? "justify-center px-2" : "px-4"} ${active ? "bg-white text-ink shadow-sm" : "text-n-800 hover:bg-white/60"}`;

function NavLink({ item, pathname, collapsed }: { item: NavItem; pathname: string; collapsed: boolean }) {
  const active = isActive(pathname, item);
  const Icon = item.icon;
  const n = useUnmatchedCount();
  const badge = item.badge === "unmatched" ? n : 0;
  const shown = badge > 99 ? "99+" : String(badge);
  return (
    <Link href={item.href} title={badge ? `${item.label} (${badge} to match)` : item.label} aria-label={badge ? `${item.label}, ${badge} to match` : item.label} aria-current={active ? "page" : undefined} className={row(active, collapsed)}>
      <Icon className="size-4 shrink-0" aria-hidden />
      {!collapsed && <span className="flex-1">{item.label}</span>}
      {badge > 0 && (collapsed
        ? <span aria-hidden className="absolute right-1 top-1 size-2 rounded-round bg-brand-red-500" />
        : <span aria-hidden className="grid h-5 min-w-5 place-items-center rounded-round bg-brand-red-500 px-2 text-xs font-semibold tabular-nums text-white">{shown}</span>)}
    </Link>
  );
}

function SidebarSearch({ collapsed }: { collapsed: boolean }) {
  if (collapsed) {
    return <Link href="/gallery" aria-label="Search ads" title="Search ads" className="btn btn-sm btn-secondary mb-2 w-full !px-0"><Search className="size-4" aria-hidden /></Link>;
  }
  return (
    <form action="/gallery" role="search" className="relative mb-2">
      <label htmlFor="global-search" className="sr-only">Search ads and concepts</label>
      <Search aria-hidden className="pointer-events-none absolute left-4 top-1/2 size-4 -translate-y-1/2 text-n-700" />
      <input id="global-search" name="q" type="search" placeholder="Search" className="h-8 w-full rounded-tight border border-control bg-card pl-10 pr-4 text-sm font-normal text-ink placeholder:text-n-700" />
    </form>
  );
}

function Sidebar() {
  const pathname = usePathname();
  const user = useMe();
  const [pref, setPref] = useState<"expanded" | "collapsed" | null>(null);
  const [narrow, setNarrow] = useState(false);

  useEffect(() => { refreshUnmatched(); }, [pathname]);
  useEffect(() => {
    try {
      const v = localStorage.getItem(PREF_KEY);
      // eslint-disable-next-line react-hooks/set-state-in-effect
      if (v === "expanded" || v === "collapsed") setPref(v);
    } catch { /* storage unavailable */ }
    const mq = window.matchMedia("(max-width: 1023px)");
    const on = () => setNarrow(mq.matches);
    on();
    mq.addEventListener("change", on);
    return () => mq.removeEventListener("change", on);
  }, []);

  // Without a saved choice the sidebar starts as an icon rail on small screens, like the Hub.
  const collapsed = (pref ?? (narrow ? "collapsed" : "expanded")) === "collapsed";
  const toggle = () => {
    const next = collapsed ? "expanded" : "collapsed";
    setPref(next);
    try { localStorage.setItem(PREF_KEY, next); } catch { /* ignore */ }
  };

  return (
    <nav aria-label="Main" className={`print:hidden sticky top-0 z-40 flex h-screen shrink-0 flex-col px-4 py-2 motion-safe:transition-[width] ${collapsed ? "w-16" : "w-64"}`}>
      <div className={`mb-2 flex ${collapsed ? "flex-col items-center gap-2" : "items-center gap-2"}`}>
        <Link href="/" title="Ad Studio" className={`flex min-w-0 flex-1 items-center gap-2 text-sm font-bold text-ink ${collapsed ? "justify-center" : ""}`}>
          <Logo size={32} />
          {!collapsed && <span className="truncate">Ad Studio</span>}
        </Link>
        <button type="button" onClick={toggle} aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"} aria-expanded={!collapsed} title={collapsed ? "Expand sidebar" : "Collapse sidebar"} className="btn btn-ghost btn-icon shrink-0 text-n-800">
          <PanelLeft className="size-[18px]" aria-hidden />
        </button>
      </div>

      <SidebarSearch collapsed={collapsed} />

      <div className="mt-0 min-h-0 flex-1 overflow-y-auto">
        {NAV.map((group, i) => (
          <div key={group.heading} className={i === 0 ? "" : "mt-2"}>
            {!collapsed && <p className="flex h-8 items-center px-4 text-xs font-medium text-muted">{group.heading}</p>}
            <div className="flex flex-col">{group.items.map((item) => <NavLink key={item.href} item={item} pathname={pathname} collapsed={collapsed} />)}</div>
          </div>
        ))}
      </div>

      <div className="border-t border-line pt-2">
        <Link href="/report" title="Generate report" className={`btn btn-md btn-primary mb-2 ${collapsed ? "btn-icon" : "w-full justify-center"}`}><FileText aria-hidden className="size-4" />{!collapsed && "Generate report"}</Link>
        <NavLink item={SETTINGS_ITEM} pathname={pathname} collapsed={collapsed} />
      </div>
      <div className={`mt-2 flex gap-2 border-t border-line pt-2 ${collapsed ? "flex-col items-center" : "items-center"}`}>
        <span title={user?.name} aria-label={user ? `Signed in as ${user.name}` : undefined} className={`grid size-8 shrink-0 place-items-center rounded-round text-xs font-semibold text-white ${user ? tint(user.email) : "bg-brand-neutral-150"}`}>{user ? initials(user.name) : ""}</span>
        {!collapsed && <span className="min-w-0 flex-1 truncate text-sm font-medium text-ink">{user?.name}</span>}
        {!collapsed && user && <form action={signOut} onSubmit={resetMe}><button type="submit" aria-label="Sign out" title="Sign out" className="btn btn-ghost btn-icon shrink-0 text-n-800"><LogOut className="size-4" aria-hidden /></button></form>}
      </div>
    </nav>
  );
}

/** The slim bar above each page: the page's title (drawn here by PageTitle) and the primary action. Same bar as the Hub. */
function TopBar() {
  return (
    <header className="shrink-0 border-b border-line text-sm text-muted print:hidden">
      <div className="column flex h-16 items-center gap-4">
        <div id="page-title" className="min-w-0 flex-1 truncate text-xl font-bold text-ink empty:hidden" />
        <div className="ml-auto"><PresenceBubbles /></div>
      </div>
    </header>
  );
}

export function AppShell({ children }: { children: ReactNode }) {
  return <Suspense fallback={null}><Shell>{children}</Shell></Suspense>;
}

function Shell({ children }: { children: ReactNode }) {
  // The sign-in page stands alone, without the sidebar.
  if (usePathname() === "/login") return <>{children}</>;
  return (
    <div className="flex min-h-screen flex-row">
      <a href="#main" className="sr-only focus:not-sr-only focus:fixed focus:left-3 focus:top-3 focus:z-50 focus:rounded-tight focus:bg-white focus:px-4 focus:py-2 focus:shadow">Skip to content</a>
      {/* usePathname is request-time data, so the sidebar sits behind Suspense; the fallback is the same width. */}
      <Suspense fallback={<div className="w-64 shrink-0" />}><Sidebar /></Suspense>
      <div className="shell my-2 mr-2 print:m-0 print:border-0 print:shadow-none flex min-h-[calc(100vh-16px)] min-w-0 flex-1 flex-col overflow-clip rounded-loose border border-line bg-paper shadow-sm first:ml-2">
        <TopBar />
        <Suspense fallback={null}><SegIndicator /></Suspense>
        <main id="main" className="paper flex min-w-0 flex-1 flex-col">
          <div className="page flex-1">{children}</div>
          {/* Pinned bars (see PageFooter) render here, full width of the panel. */}
          <div id="page-footer" className="sticky bottom-0 z-30 empty:hidden" />
        </main>
      </div>
      <DummyToggle />
    </div>
  );
}
