import Link from "next/link";
import { connection } from "next/server";
import { PlayCircle } from "lucide-react";
import { PageHeader, EmptyState } from "@/components/ui/primitives";
import { Loadable } from "@/components/ui/loadable";
import { isVideoAd } from "@/components/ads/badges";
import { VideoAds } from "@/components/gallery/VideoAds";
import { rates, totalsByAd } from "@/lib/analytics/aggregate";
import type { AdStat } from "@/components/gallery/AdFilters";
import { getDb } from "@/db";
import { loadWorkspace } from "@/lib/db/workspace";
import { getVideoLibrary } from "@/lib/db/videos";
import { fmtDate } from "@/lib/format";
import type { VideoFile } from "@/lib/import/drive";

export const metadata = { title: "Video Gallery · Ad Studio" };

const WELL = 200;
const tile = "rounded-loose border border-brand-neutral-200 bg-white p-4 transition-colors hover:border-brand-green-500";
const well = "flex items-center justify-center overflow-hidden rounded-tight bg-brand-neutral-100";

const duration = (ms?: number) => {
  if (!ms) return "";
  const s = Math.round(ms / 1000);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
};

function VideoTile({ v }: { v: VideoFile }) {
  const ratio = v.width && v.height ? v.width / v.height : 16 / 9;
  return (
    <li>
      <a href={v.link ?? `https://drive.google.com/file/d/${v.id}/view`} target="_blank" rel="noreferrer" className={`${tile} flex flex-col gap-4`}>
        <div className={well} style={{ height: WELL }}>
          <div className="relative overflow-hidden" style={{ width: `min(100%, ${Math.round(WELL * ratio)}px)`, aspectRatio: `${ratio}` }}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={`/api/drive/${v.id}`} alt="" loading="lazy" className="size-full object-cover" />
            <PlayCircle aria-hidden className="absolute bottom-2 left-2 size-6 text-white drop-shadow" />
          </div>
        </div>
        <div className="min-w-0">
          <p className="break-words text-sm font-medium">{v.name.replace(/\.[^.]+$/, "")}</p>
          <p className="text-xs text-muted">{[duration(v.durationMs), v.width && v.height ? `${v.width}×${v.height}` : "", v.folder, v.modifiedTime ? fmtDate(v.modifiedTime.slice(0, 10), { month: "short", year: "numeric" }) : ""].filter(Boolean).join(" · ")}</p>
        </div>
      </a>
    </li>
  );
}

async function Content({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  await connection();
  const params = await searchParams;
  const ws = await loadWorkspace();
  const lib = await getVideoLibrary(ws.db ?? (await getDb()));
  const ads = ws.ads.filter(isVideoAd);
  const stats: Record<string, AdStat> = {};
  for (const [name, t] of totalsByAd(ws.daily)) stats[name] = { impressions: t.impressions, ctr: rates(t).ctr, spend: t.spend, conversions: t.conversions };
  if (!ads.length && !lib?.files.length) {
    return <EmptyState title="No video yet" body="Video, CTV and streaming ads appear here once they're in the Ad Repository. Add a Drive folder under Settings → Data management to include other video content." action={<Link href="/settings" className="btn btn-sm btn-secondary">Open Data management</Link>} />;
  }
  return (
    <div className="space-y-8">
      <VideoAds ads={ads} stats={stats} initial={{ q: params.q, platform: params.platform, status: params.status, persona: params.persona, funnel: params.funnel, data: params.data, sort: params.sort }} />
      {lib && (
        <section aria-labelledby="video-other">
          <h2 id="video-other" className="mb-4 text-sm font-medium">Other video <span className="font-normal text-muted">· {lib.files.length} from {lib.folderName}</span></h2>
          {lib.files.length ? <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">{lib.files.map((v) => <VideoTile key={v.id} v={v} />)}</ul> : <p className="text-sm text-muted">No videos found in that folder.</p>}
        </section>
      )}
    </div>
  );
}

export default function VideoGalleryPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  return (
    <>
      <PageHeader title="Video Gallery" />
      <Loadable><Content searchParams={searchParams} /></Loadable>
    </>
  );
}
