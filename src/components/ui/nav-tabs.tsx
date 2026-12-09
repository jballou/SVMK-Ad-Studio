"use client";

import { UnderlineTabs } from "./underline-tabs";
import { usePathname } from "next/navigation";
import { Suspense } from "react";

export interface TabItem {
  href: string;
  label: string;
}

function Tabs({ items, label }: { items: TabItem[]; label: string }) {
  const pathname = usePathname();
  return <TabList items={items} label={label} pathname={pathname} />;
}

function TabList({ items, label, pathname }: { items: TabItem[]; label: string; pathname: string }) {
  return <div className="mb-6"><UnderlineTabs items={items} label={label} pathname={pathname} /></div>;
}

/** Link-based tabs. usePathname is request-time data, so it sits behind Suspense. */
export function NavTabs({ items, label }: { items: TabItem[]; label: string }) {
  return (
    <Suspense fallback={<TabList items={items} label={label} pathname="" />}>
      <Tabs items={items} label={label} />
    </Suspense>
  );
}
