import Link from "next/link";
import { connection } from "next/server";
import { PlayCircle } from "lucide-react";
import { PageHeader, EmptyState } from "@/components/ui/primitives";
import { Loadable } from "@/components/ui/loadable";
import { AdArt } from "@/components/ads/AdArt";
import { FormatIcon, PlatformBadge, isVideoAd } from "@/components/ads/badges";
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

async function Content() {
  await connection();
  const ws = await loadWorkspace();
  const lib = await getVideoLibrary(ws.db ?? (await getDb()));
  const ads = ws.ads.filter(isVideoAd);
  if (!ads.length && !lib?.files.length) {
    return <EmptyState title="No video yet" body="Video, CTV and streaming ads appear here once they're in the Ad Repository. Add a Drive folder under Settings → Data management to include other video content." action={<Link href="/settings" className="btn btn-sm btn-secondary">Open Data management</Link>} />;
  }
  return (
    <div className="space-y-8">
      <section aria-labelledby="video-ads">
        <h2 id="video-ads" className="mb-4 text-sm font-medium">Video ads <span className="font-normal text-muted">· {ads.length}</span></h2>
        {ads.length ? (
          <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
            {ads.map((a) => (
              <li key={a.id}>
                <Link href={`/gallery/${encodeURIComponent(a.name)}`} className={`${tile} flex flex-col gap-4`}>
                  <div className={well} style={{ height: WELL }}>
                    <div style={{ width: `min(100%, ${Math.round(WELL * (a.width / a.height))}px)` }} className="overflow-hidden"><AdArt art={a.art} copy={a.copy} width={a.width} height={a.height} showCta composition={a.composition} placementKey={a.placement} imageUrl={a.imageUrl} /></div>
                  </div>
                  <div className="min-w-0 space-y-2">
                    <p className="break-words text-sm font-medium">{a.campaign || a.conceptKey}</p>
                    <div className="flex flex-wrap items-center gap-2 text-xs text-muted">
                      <FormatIcon ad={a} /><PlatformBadge platform={a.platform} /><span>{a.width}×{a.height}</span>
                    </div>
                  </div>
                </Link>
              </li>
            ))}
          </ul>
        ) : <p className="text-sm text-muted">No video, CTV or streaming ads yet.</p>}
      </section>
      {lib && (
        <section aria-labelledby="video-other">
          <h2 id="video-other" className="mb-4 text-sm font-medium">Other video <span className="font-normal text-muted">· {lib.files.length} from {lib.folderName}</span></h2>
          {lib.files.length ? <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">{lib.files.map((v) => <VideoTile key={v.id} v={v} />)}</ul> : <p className="text-sm text-muted">No videos found in that folder.</p>}
        </section>
      )}
    </div>
  );
}

export default function VideoGalleryPage() {
  return (
    <>
      <PageHeader title="Video Gallery" description="Video, CTV, streaming and YouTube ads, plus other video content from the Drive folder set in Settings." />
      <Loadable><Content /></Loadable>
    </>
  );
}
