import { BarChart3, ClipboardCheck, Clapperboard, Images, LayoutDashboard, Inbox, Library, Link2, PanelsTopLeft, CalendarRange, Settings, type LucideIcon } from "lucide-react";

export interface NavItem {
  href: string;
  label: string;
  icon: LucideIcon;
  /** Shows the unmatched-ads count as an inbox badge. */
  badge?: "unmatched";
  /** Extra path prefixes that should light this item up. */
  match?: string[];
}

export const NAV: { heading: string; items: NavItem[] }[] = [
  { heading: "Workspace", items: [
    { href: "/", label: "Dashboard", icon: LayoutDashboard },
    { href: "/gallery", label: "Ad gallery", icon: Images },
    { href: "/video-gallery", label: "Video Gallery", icon: Clapperboard },
    { href: "/landing-gallery", label: "Landing Pages", icon: PanelsTopLeft },
    { href: "/unmatched", label: "Unmatched ads", icon: Inbox, badge: "unmatched" },
  ] },
  { heading: "Performance", items: [
    { href: "/performance", label: "Analytics", icon: BarChart3 },
    { href: "/scorecards", label: "Scorecards", icon: ClipboardCheck },
  ] },
  { heading: "Manage", items: [
    { href: "/campaigns", label: "Campaigns", icon: CalendarRange },
    { href: "/landing-pages", label: "LP repository", icon: Link2 },
    { href: "/library", label: "Library", icon: Library },
  ] },
];

/** Pinned to the bottom of the sidebar, like Preferences in the Hub. */
export const SETTINGS_ITEM: NavItem = { href: "/settings", label: "Settings", icon: Settings };

export function isActive(pathname: string, item: NavItem): boolean {
  if (item.href === "/") return pathname === "/";
  if (item.href === "/batches") return pathname === "/batches";
  return pathname === item.href || pathname.startsWith(`${item.href}/`) || !!item.match?.some((m) => pathname.startsWith(m));
}
