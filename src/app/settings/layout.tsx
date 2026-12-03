import { TabStrip } from "@/components/ui/tab-strip";
import { PageHeader } from "@/components/ui/primitives";

export default function SettingsLayout({ children }: LayoutProps<"/settings">) {
  return (
    <>
      <PageHeader title="Settings" description="Data, connections, benchmarks, scoring rules, tags and people." />
      <TabStrip label="Settings sections" tabs={[
        { href: "/settings", label: "Data management", icon: "database" },
        { href: "/settings/assets", label: "Asset management", icon: "assets" },
        { href: "/settings/integrations", label: "Integrations", icon: "plug" },
        { href: "/settings/benchmarks", label: "Benchmarks", icon: "gauge" },
        { href: "/settings/scorecards", label: "Scorecard rules", icon: "scorecard" },
        { href: "/settings/templates", label: "Templates", icon: "template" },
        { href: "/settings/platforms", label: "Platforms", icon: "platforms" },
        { href: "/settings/tags", label: "Tags", icon: "tags" },
        { href: "/settings/team", label: "Team", icon: "team" },
      ]} />
      {children}
    </>
  );
}
