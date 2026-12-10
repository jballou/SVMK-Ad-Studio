import { EditGate } from "@/components/auth/edit-gate";
import { TabStrip } from "@/components/ui/tab-strip";
import { PageHeader } from "@/components/ui/primitives";

export default function SettingsLayout({ children }: LayoutProps<"/settings">) {
  return (
    <>
      <PageHeader title="Settings" description="Data, connections, benchmarks, scoring rules, tags and people." />
      <TabStrip label="Settings sections" tabs={[
        { href: "/settings", label: "Data sources", icon: "database" },
        { href: "/settings/assets", label: "Asset management", icon: "assets" },
        { href: "/settings/benchmarks", label: "Benchmarks", icon: "gauge" },
        { href: "/settings/scorecards", label: "Scorecard rules", icon: "scorecard" },
        { href: "/settings/platforms", label: "Platforms", icon: "platforms" },
        { href: "/settings/specs", label: "Ad specs", icon: "specs" },
        { href: "/settings/tags", label: "Tags", icon: "tags" },
        { href: "/settings/content-tags", label: "Content tags", icon: "hash" },
        { href: "/settings/team", label: "Team", icon: "team", adminOnly: true },
        { href: "/settings/activity", label: "Activity", icon: "activity", adminOnly: true },
      ]} />
      <EditGate>{children}</EditGate>
    </>
  );
}
