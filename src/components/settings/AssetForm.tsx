"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { LoaderCircle, Plus, X } from "lucide-react";
import { createAssetsAction } from "@/app/actions";
import { OPTIONS, adName, checkFields, checkFile, fileName, isCarousel, isVideo, type AssetFields, type AssetFile } from "@/lib/assets/naming";

const input = "h-10 w-full rounded-tight border border-line bg-background px-4 text-sm";
const blank: AssetFields = { ssScs: "", icp: "", geo: "", platform: "", funnel: "", format: "", contentTag: "", creativeName: "", month: "", year: String(new Date().getFullYear()), campaign: "", status: "Live" };
const emptyFile = (): AssetFile => ({ size: "", link: "" });

function Select({ label, value, onChange, options }: { label: string; value: string; onChange: (v: string) => void; options: readonly string[] }) {
  return (
    <label className="block text-xs font-medium text-muted">{label}
      <select value={value} onChange={(e) => onChange(e.target.value)} className={`${input} mt-2`}><option value="">Select…</option>{options.map((o) => <option key={o}>{o}</option>)}</select>
    </label>
  );
}

/** The Ad Repository tab as a form: pick the shared fields once, add a row per file, and the file and ad names are built exactly as the sheet builds them. */
export function AssetForm({ campaigns }: { campaigns: string[] }) {
  const router = useRouter();
  const [f, setF] = useState<AssetFields>(blank);
  const [files, setFiles] = useState<AssetFile[]>([emptyFile()]);
  const [state, setState] = useState<{ working: boolean; errors: string[]; done?: string[] }>({ working: false, errors: [] });
  const set = (k: keyof AssetFields) => (v: string) => setF((p) => ({ ...p, [k]: v }));
  const setFile = (i: number, patch: Partial<AssetFile>) => setFiles((p) => p.map((x, j) => (j === i ? { ...x, ...patch } : x)));
  const carousel = isCarousel(f.format), video = isVideo(f.format);
  const ready = checkFields(f).length === 0;

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setState({ working: true, errors: [] });
    const r = await createAssetsAction(f, files.map((x) => ({ ...x, slide: carousel ? x.slide : undefined })));
    if (!r.ok) return setState({ working: false, errors: r.errors });
    setState({ working: false, errors: [], done: r.names });
    setFiles([emptyFile()]);
    router.refresh();
  };

  return (
    <form onSubmit={submit} className="space-y-6">
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Select label="SS/SCS" value={f.ssScs} onChange={set("ssScs")} options={OPTIONS.ssScs} />
        <Select label="ICP" value={f.icp} onChange={set("icp")} options={OPTIONS.icp} />
        <Select label="Geo" value={f.geo} onChange={set("geo")} options={OPTIONS.geo} />
        <Select label="Platform" value={f.platform} onChange={set("platform")} options={OPTIONS.platform} />
        <Select label="Funnel" value={f.funnel} onChange={set("funnel")} options={OPTIONS.funnel} />
        <Select label="Format" value={f.format} onChange={set("format")} options={OPTIONS.format} />
        <label className="block text-xs font-medium text-muted">Content tag (optional)<input value={f.contentTag} onChange={(e) => set("contentTag")(e.target.value)} inputMode="numeric" placeholder="368" className={`${input} mt-2`} /></label>
        <label className="block text-xs font-medium text-muted">Creative name<input value={f.creativeName} onChange={(e) => set("creativeName")(e.target.value.replace(/\s+/g, ""))} placeholder="IntuitiveMeetsPowerful" className={`${input} mt-2`} /></label>
        <Select label="Month" value={f.month} onChange={set("month")} options={OPTIONS.month} />
        <Select label="Year" value={f.year} onChange={set("year")} options={OPTIONS.year} />
        <label className="block text-xs font-medium text-muted">Campaign
          <input list="asset-campaigns" value={f.campaign} onChange={(e) => set("campaign")(e.target.value)} placeholder="Pick or type a new one" className={`${input} mt-2`} />
          <datalist id="asset-campaigns">{campaigns.map((c) => <option key={c} value={c} />)}</datalist>
        </label>
        <Select label="Status" value={f.status} onChange={set("status")} options={OPTIONS.status} />
      </div>

      <div className="space-y-4">
        <p className="text-sm font-medium">Files <span className="font-normal text-muted">· one row per size{carousel ? " and slide" : ""}</span></p>
        {files.map((file, i) => {
          const problems = ready ? checkFile(f, file).filter((p) => !(!file.size && p.startsWith("Size")) && !(p.startsWith("Add the Drive") && !file.link && !file.size)) : [];
          return (
            <div key={i} className="rounded-tight bg-brand-neutral-100 p-4">
              <div className="grid items-end gap-4 sm:grid-cols-[8rem_6rem_1fr_1fr_auto]">
                <label className="block text-xs font-medium text-muted">Size (pixels)<input value={file.size} onChange={(e) => setFile(i, { size: e.target.value })} placeholder="1200x628" className={`${input} mt-2`} /></label>
                {carousel ? <Select label="Slide" value={file.slide ?? ""} onChange={(v) => setFile(i, { slide: v })} options={OPTIONS.slide} /> : <span aria-hidden />}
                <label className="block text-xs font-medium text-muted">Drive link to the file<input value={file.link} onChange={(e) => setFile(i, { link: e.target.value })} placeholder="https://drive.google.com/file/d/…" className={`${input} mt-2`} /></label>
                {video ? <label className="block text-xs font-medium text-muted">Drive link to the SRT<input value={file.srtLink ?? ""} onChange={(e) => setFile(i, { srtLink: e.target.value })} placeholder="optional" className={`${input} mt-2`} /></label> : <span aria-hidden />}
                <button type="button" aria-label={`Remove file ${i + 1}`} disabled={files.length === 1} onClick={() => setFiles((p) => p.filter((_, j) => j !== i))} className="btn btn-sm btn-ghost"><X aria-hidden /></button>
              </div>
              {ready && file.size && <p className="mt-2 break-all text-xs text-muted">{fileName(f, file)}</p>}
              {problems.length > 0 && <p className="mt-2 text-xs text-red-700">{problems.join(" ")}</p>}
            </div>
          );
        })}
        <button type="button" onClick={() => setFiles((p) => [...p, { ...emptyFile(), slide: carousel ? OPTIONS.slide[Math.min(p.length, 8)] : undefined }])} className="btn btn-sm btn-ghost"><Plus aria-hidden /> Add a file</button>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-4 border-t border-line pt-4">
        <p className="text-xs text-muted">{ready ? <>Ad name <span className="font-medium text-ink">{adName(f)}</span>. It joins this ad to its copy, performance and campaign.</> : "Fill in the shared fields to see the names."}</p>
        <button type="submit" disabled={state.working} className="btn btn-md btn-primary">{state.working && <LoaderCircle className="animate-spin" aria-hidden />} Add to the library</button>
      </div>
      {state.errors.length > 0 && <ul role="alert" className="space-y-2 text-sm text-red-700">{state.errors.map((e) => <li key={e}>{e}</li>)}</ul>}
      {state.done && <p role="status" className="text-sm text-muted">Added {state.done.length} {state.done.length === 1 ? "ad" : "ads"}: {state.done.join(", ")}. {state.done.length === 1 ? "It is" : "They are"} in the Ad gallery now.</p>}
    </form>
  );
}
