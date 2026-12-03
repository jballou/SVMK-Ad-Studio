import Link from "next/link";
import { AdArt } from "@/components/ads/AdArt";
import { Card } from "@/components/ui/primitives";
import type { CampaignGroup } from "@/lib/db/dam";
import { PLATFORM_LABEL } from "@/lib/ui/colors";

const TILE = 160;

/** Ads grouped the way the Campaign Index groups them: campaign, then funnel stage and audience, each ad one tile. */
export function CampaignGallery({ groups }: { groups: CampaignGroup[] }) {
  return (
    <div className="space-y-8">
      {groups.map((g) => (
        <Card key={g.campaign} title={g.campaign} description={`${g.adCount} ads in Ad Studio${g.pictureCount < g.adCount ? ` · ${g.adCount - g.pictureCount} without a picture` : ""}`}>
          <div className="space-y-6">
            {g.rows.map(({ row, ads, missing }) => (
              <section key={row.id} aria-label={[row.funnel, row.icp].filter(Boolean).join(" ")}>
                <p className="text-sm font-medium">{[row.funnel, row.icp, row.format].filter(Boolean).join(" · ")}</p>
                <p className="text-xs text-muted">{[row.platforms, row.geo, row.month && row.year ? `${row.month.trim()} ${row.year}` : row.year, row.abTest && row.abTest !== "N/A" ? `Test: ${row.abTest}` : ""].filter(Boolean).join(" · ")}</p>
                {ads.length > 0 && (
                  <ul className="mt-4 flex flex-wrap gap-4">
                    {ads.map((a) => {
                      const r = a.cover.width / a.cover.height;
                      return (
                        <li key={a.name} style={{ width: TILE }} className="flex flex-col gap-2">
                          <Link href={`/gallery/${encodeURIComponent(a.cover.name)}`} className="block overflow-hidden rounded-tight border border-brand-neutral-200" style={{ aspectRatio: r >= 1 ? "1 / 1" : undefined }}>
                            <AdArt width={a.cover.width} height={a.cover.height} imageUrl={a.cover.imageUrl} showCta={false} />
                          </Link>
                          <span className="break-words text-xs font-medium">{a.name}</span>
                          <span className="text-xs text-muted">{a.sizes} {a.sizes === 1 ? "size" : "sizes"} · {PLATFORM_LABEL[a.cover.platform] ?? a.cover.platform}</span>
                        </li>
                      );
                    })}
                  </ul>
                )}
                {missing > 0 && <p className="mt-2 text-xs text-muted">{missing} listed {missing === 1 ? "ad isn't" : "ads aren't"} in the Ad Repository yet.</p>}
              </section>
            ))}
          </div>
        </Card>
      ))}
    </div>
  );
}
