"use client";

import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { FolderOpen, LoaderCircle, Plus, UploadCloud, X } from "lucide-react";
import { DriveIcon } from "@/components/ads/DriveIcon";
import { Combobox, type ComboOption } from "@/components/ui/combobox";
import { ContentTagPicker } from "@/components/settings/ContentTagPicker";
import type { ContentTag } from "@/lib/content-tags/parse";
import { LaunchDatePicker } from "@/components/settings/LaunchDatePicker";
import { createAssetsAction, listDriveFolderAction, prepareUploadsAction, previewRouteAction } from "@/app/actions";
import { extOf, probe, putToDrive } from "@/lib/assets/probe";
import { OPTIONS, PLATFORM_LABELS, adName, checkFields, checkFile, expandSlides, fileName, hasLength, slideCount, isCarousel, isVideo, joinFormat, splitFormat, type AssetFields, type AssetFile } from "@/lib/assets/naming";

const control = "h-10 w-full rounded-tight border border-line bg-white px-4 text-sm text-ink placeholder:text-n-500 focus-visible:border-brand";
const blank: AssetFields = { ssScs: "", icp: "", geo: "", platform: "", funnel: "", format: "", contentTag: "", creativeName: "", month: "", year: String(new Date().getFullYear()), campaign: "", status: "Live" };
/** A file row in the form. `blob` / `blobs` are files from this computer that upload to Drive on submit (one per slide for a carousel). */
type Row = AssetFile & { blob?: File; blobs?: File[] };
const emptyFile = (): Row => ({ size: "", link: "" });
const driveLink = (id: string) => `https://drive.google.com/file/d/${id}/view`;
const byName = (a: File, b: File) => a.name.localeCompare(b.name, undefined, { numeric: true });
const mb = (n: number) => `${(n / 1e6).toFixed(n > 1e7 ? 0 : 1)} MB`;

/** Label on the left, control on the right (stacked on narrow screens). */
const row = "grid gap-2 sm:grid-cols-[11rem_minmax(0,1fr)] sm:gap-x-4";
const labelBox = "flex flex-col justify-center sm:min-h-10";

function Field({ label, hint, children, htmlFor, icon }: { label: string; hint?: string; children: ReactNode; htmlFor?: string; icon?: ReactNode }) {
  return (
    <div className={row}>
      <label htmlFor={htmlFor} className={`${labelBox} text-sm font-medium text-ink`}><span className="flex items-center gap-2">{icon}{label}</span>{hint && <span className="text-xs font-normal text-muted">{hint}</span>}</label>
      <div className="min-w-0 space-y-2">{children}</div>
    </div>
  );
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="space-y-6 border-b border-line pb-8 last:border-b-0 last:pb-0">
      <h3 className="text-base font-bold text-ink">{title}</h3>
      {children}
    </section>
  );
}

function Select({ label, value, onChange, options }: { label: string; value: string; onChange: (v: string) => void; options: readonly string[] }) {
  const id = useId();
  return (
    <Field label={label} htmlFor={id}>
      <select id={id} value={value} onChange={(e) => onChange(e.target.value)} className={control}><option value="">Select…</option>{options.map((o) => <option key={o}>{o}</option>)}</select>
    </Field>
  );
}

const spin = "[appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none";

/** Width and height as two number fields (number keypad on phones); the form keeps them as one "WxH" string, like the sheet. */
function SizeFields({ size, onChange }: { size: string; onChange: (size: string) => void }) {
  const wId = useId(), hId = useId();
  const [w = "", h = ""] = size.toLowerCase().split("x");
  const join = (nw: string, nh: string) => onChange(nw || nh ? `${nw}x${nh}` : "");
  const digits = (v: string) => v.replace(/\D/g, "").slice(0, 5);
  return (
    <fieldset className={row}>
      <legend className="sr-only">Dimensions in pixels</legend>
      <span aria-hidden className={`${labelBox} text-sm font-medium text-ink`}>Dimensions<span className="text-xs font-normal text-muted">Pixels</span></span>
      <div className="grid max-w-sm grid-cols-2 items-start gap-4">
        {([["W", "Width", wId, w, (v: string) => join(digits(v), h)], ["H", "Height", hId, h, (v: string) => join(w, digits(v))]] as const).map(([abbr, name, id, value, set]) => (
          <label key={id} htmlFor={id} className="relative flex h-10">
            <span aria-hidden className="pointer-events-none absolute inset-y-0 left-4 flex items-center text-xs font-bold leading-none text-n-500">{abbr}</span>
            <span className="sr-only">{name} in pixels</span>
            <input id={id} type="number" inputMode="numeric" pattern="[0-9]*" min={1} step={1} value={value} onChange={(e) => set(e.target.value)} placeholder={abbr === "W" ? "1200" : "628"} className={`${control} pl-8 ${spin}`} />
          </label>
        ))}
      </div>
    </fieldset>
  );
}

const ADD = "__add__";

/** A dropdown with "+ Add new" at the bottom; a new value joins the list for this form. */
function SelectAdd({ label, value, onChange, options, emptyLabel = "Select…", clean }: { label: string; value: string; onChange: (v: string) => void; options: readonly (string | { value: string; label: string })[]; emptyLabel?: string; clean?: (v: string) => string | null }) {
  const id = useId();
  const [extra, setExtra] = useState<string[]>([]);
  const [adding, setAdding] = useState(false);
  const [draft, setDraft] = useState("");
  const base = options.map((o) => (typeof o === "string" ? { value: o, label: o } : o));
  const all = [...base, ...extra.filter((e) => !base.some((b) => b.value === e)).map((e) => ({ value: e, label: e }))];
  const add = () => {
    const v = clean ? clean(draft.trim()) : draft.trim();
    if (!v) return;
    const same = all.find((o) => o.value.toLowerCase() === v.toLowerCase() || o.label.toLowerCase() === v.toLowerCase());
    if (!same) setExtra((p) => [...p, v]);
    onChange(same?.value ?? v);
    setAdding(false); setDraft("");
  };
  return (
    <Field label={label} htmlFor={id}>
      <select id={id} value={adding ? ADD : value} onChange={(e) => { if (e.target.value === ADD) setAdding(true); else { setAdding(false); onChange(e.target.value); } }} className={control}>
        <option value="">{emptyLabel}</option>
        {all.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
        <option value={ADD}>+ Add new</option>
      </select>
      {adding && (
        <div className="flex items-center gap-2">
          <input autoFocus value={draft} onChange={(e) => setDraft(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); add(); } if (e.key === "Escape") { setAdding(false); setDraft(""); } }} placeholder={`New ${label.toLowerCase()} value`} aria-label={`New ${label} value`} maxLength={20} className={control} />
          <button type="button" onClick={add} disabled={!draft.trim()} className="btn btn-md btn-secondary shrink-0">Add</button>
          <button type="button" onClick={() => { setAdding(false); setDraft(""); }} className="btn btn-md btn-ghost shrink-0">Cancel</button>
        </div>
      )}
    </Field>
  );
}

/** Short lists read better as one row of choices than as a dropdown. */
function Choice({ label, value, onChange, options }: { label: string; value: string; onChange: (v: string) => void; options: readonly string[] }) {
  return (
    <Field label={label}>
      <div role="radiogroup" aria-label={label} className="flex flex-wrap gap-2">
        {options.map((o) => (
          <button key={o} type="button" role="radio" aria-checked={value === o} onClick={() => onChange(o)} className={`h-10 rounded-tight border px-4 text-sm ${value === o ? "border-brand bg-brand/10 font-medium text-brand" : "border-line bg-white text-n-700 hover:bg-n-150"}`}>{o}</button>
        ))}
      </div>
    </Field>
  );
}

/** The Ad Repository tab as an intake form: answer top to bottom, add a row per file, and the file and ad names are built exactly as the sheet builds them. */
export function AssetForm({ campaigns, tags = [] }: { campaigns: ComboOption[]; tags?: ContentTag[] }) {
  const router = useRouter();
  const ids = { tag: useId(), name: useId(), campaign: useId(), slides: useId() };
  const [f, setF] = useState<AssetFields>(blank);
  const [files, setFiles] = useState<Row[]>([emptyFile()]);
  const [route, setRoute] = useState<{ path: string[]; missed: string[] } | { error: string } | null>(null);
  const [progress, setProgress] = useState<{ label: string; pct: number } | null>(null);
  const [over, setOver] = useState(false);
  const [folderLink, setFolderLink] = useState("");
  const [intake, setIntake] = useState<{ working: boolean; error?: string }>({ working: false });
  const pick = useRef<HTMLInputElement>(null);
  const pickFolder = useRef<HTMLInputElement>(null);
  const [state, setState] = useState<{ working: boolean; errors: string[]; done?: string[]; sheetError?: string }>({ working: false, errors: [] });
  const set = (k: keyof AssetFields) => (v: string) => setF((p) => ({ ...p, [k]: v }));
  const setFile = (i: number, patch: Partial<Row>) => setFiles((p) => p.map((x, j) => (j === i ? { ...x, ...patch } : x)));
  const { kind, length } = splitFormat(f.format);
  const carousel = isCarousel(f.format), video = isVideo(f.format);
  const ready = checkFields(f).length === 0;

  const hasLocal = files.some((x) => x.blob || x.blobs?.length);
  const routable = hasLocal && !!f.ssScs && !!f.icp && !!f.platform && !!f.funnel;
  const routeKey = [f.ssScs, f.icp, f.platform, f.funnel].join("|");
  useEffect(() => {
    if (!routable) return;
    let live = true;
    previewRouteAction({ ssScs: f.ssScs, icp: f.icp, platform: f.platform, funnel: f.funnel }).then((r) => { if (live) setRoute(r.ok ? { path: r.path, missed: r.missed } : { error: r.error }); });
    return () => { live = false; };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [routable, routeKey]);

  /** Puts dropped or chosen files into the form: a carousel takes them as its slides, anything else gets a row per file. */
  const addLocal = async (list: File[]) => {
    const picked = list.filter((x) => x.size > 0 && !x.name.startsWith(".")).sort(byName);
    if (!picked.length) return;
    setIntake({ working: true });
    const dims = await Promise.all(picked.map(probe));
    const size = (i: number) => (dims[i].w && dims[i].h ? `${dims[i].w}x${dims[i].h}` : "");
    setFiles((prev) => {
      const keep = prev.filter((x) => x.size || x.link || x.blob || x.blobs?.length || x.slideLinks?.some(Boolean));
      if (carousel) {
        const slides = picked.slice(0, OPTIONS.slide.length);
        setF((p) => ({ ...p, slides: String(Math.max(2, slides.length)) }));
        return [...keep, { size: size(0), link: "", blobs: slides }];
      }
      return [...keep, ...picked.map((blob, i): Row => ({ size: size(i), link: "", blob }))];
    });
    setIntake({ working: false, error: carousel && picked.length > OPTIONS.slide.length ? `A carousel has up to ${OPTIONS.slide.length} slides, so only the first ${OPTIONS.slide.length} were added.` : undefined });
  };

  const addFromFolder = async () => {
    setIntake({ working: true });
    const r = await listDriveFolderAction(folderLink);
    if (!r.ok) return setIntake({ working: false, error: r.error });
    const items = r.items.filter((x) => /^(image|video|audio)\//.test(x.mimeType) || x.mimeType === "text/html" || x.mimeType === "application/zip");
    if (!items.length) return setIntake({ working: false, error: `No pictures, videos or audio in "${r.name}".` });
    const sz = (x: { width?: number; height?: number }) => (x.width && x.height ? `${x.width}x${x.height}` : "");
    setFiles((prev) => {
      const keep = prev.filter((x) => x.size || x.link || x.slideLinks?.some(Boolean) || x.blob || x.blobs?.length);
      if (carousel) {
        const slides = items.slice(0, OPTIONS.slide.length);
        setF((p) => ({ ...p, slides: String(Math.max(2, slides.length)) }));
        return [...keep, { size: sz(slides[0]), link: "", slideLinks: slides.map((x) => driveLink(x.id)) }];
      }
      return [...keep, ...items.map((x): Row => ({ size: sz(x), link: driveLink(x.id) }))];
    });
    setFolderLink("");
    setIntake({ working: false });
  };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setState({ working: true, errors: [] });
    const slides = slideCount(f);
    const flat: (AssetFile & { blob?: File })[] = files.flatMap((x): (AssetFile & { blob?: File })[] => slides
      ? Array.from({ length: slides }, (_, k) => ({ size: x.size, slide: `C${k + 1}`, link: x.slideLinks?.[k] ?? "", blob: x.blobs?.[k] }))
      : [{ size: x.size, link: x.link, srtLink: x.srtLink, blob: x.blob }]);
    const pending = flat.map((x, i) => ({ x, i })).filter(({ x }) => x.blob);
    if (pending.length) {
      const prep = await prepareUploadsAction(f, pending.map(({ x }) => ({ size: x.size, slide: x.slide, mimeType: x.blob!.type, bytes: x.blob!.size, ext: extOf(x.blob!.name) })));
      if (!prep.ok) return setState({ working: false, errors: prep.errors });
      const total = pending.reduce((n, { x }) => n + x.blob!.size, 0);
      let before = 0;
      try {
        for (const [k, { x, i }] of pending.entries()) {
          const plan = prep.plans[k];
          const id = await putToDrive(plan.url, x.blob!, (sent) => setProgress({ label: `${k + 1} of ${pending.length}: ${x.blob!.name}`, pct: Math.round(((before + sent) / total) * 100) }));
          before += x.blob!.size;
          flat[i] = { ...x, link: driveLink(id) };
        }
      } catch (err) {
        setProgress(null);
        return setState({ working: false, errors: [`${err instanceof Error ? err.message : "Upload failed."} Nothing was added to the library${before ? "; files that finished are already in Drive" : ""}.`] });
      }
      setProgress(null);
    }
    const r = await createAssetsAction(f, flat.map(({ blob, ...x }) => { void blob; return x; }));
    if (!r.ok) return setState({ working: false, errors: r.errors });
    setState({ working: false, errors: [], done: r.names, sheetError: r.sheetError });
    setFiles([emptyFile()]);
    router.refresh();
  };

  return (
    <form onSubmit={submit} className="max-w-3xl space-y-8">
      <Section title="Campaign">
        <Field label="Campaign" htmlFor={ids.campaign}>
          <Combobox id={ids.campaign} value={f.campaign} onChange={set("campaign")} options={campaigns} placeholder="Search campaigns or type a new one" className={control} />
        </Field>
        <Choice label="Status" value={f.status} onChange={set("status")} options={OPTIONS.status} />
      </Section>

      <Section title="Audience and placement">
        <SelectAdd label="SS or SCS" value={f.ssScs} onChange={set("ssScs")} options={OPTIONS.ssScs} />
        <SelectAdd label="Geo" value={f.geo} onChange={set("geo")} options={OPTIONS.geo} />
        <SelectAdd label="ICP / Audience" value={f.icp} onChange={set("icp")} options={OPTIONS.icp} />
        <SelectAdd label="Platform" value={f.platform} onChange={set("platform")} options={OPTIONS.platform.map((value) => ({ value, label: PLATFORM_LABELS[value] ?? value }))} />
        <Select label="Funnel stage" value={f.funnel} onChange={set("funnel")} options={OPTIONS.funnel} />
        <Select label="Format" value={kind} onChange={(k) => set("format")(joinFormat(k, length))} options={OPTIONS.format} />
        {carousel && (
          <Field label="Number of slides" hint="2 to 9" htmlFor={ids.slides}>
            <input id={ids.slides} type="number" inputMode="numeric" pattern="[0-9]*" min={2} max={OPTIONS.slide.length} step={1} value={f.slides ?? ""} onChange={(e) => set("slides")(e.target.value.replace(/\D/g, "").slice(0, 1))} placeholder="5" className={`${control} max-w-40 ${spin}`} />
          </Field>
        )}
        {hasLength(kind) && <SelectAdd label="Length" value={length} onChange={(l) => set("format")(joinFormat(kind, l))} options={OPTIONS.length} emptyLabel="No length" clean={(v) => { const m = /^(\d{1,3})\s*s?$/i.exec(v); return m ? `${Number(m[1])}s` : null; }} />}
      </Section>

      <Section title="Creative">
        <Field label="Creative name" hint="Letters and numbers, no spaces" htmlFor={ids.name}>
          <input id={ids.name} value={f.creativeName} onChange={(e) => set("creativeName")(e.target.value.replace(/\s+/g, ""))} placeholder="IntuitiveMeetsPowerful" className={control} />
        </Field>
        <Field label="Content tag" hint="Optional. Search the messaging library" htmlFor={ids.tag}>
          <ContentTagPicker id={ids.tag} value={f.contentTag} onChange={set("contentTag")} tags={tags} />
        </Field>
        <LaunchDatePicker label="Launch date" value={{ month: f.month, year: f.year, day: f.day ?? "" }} onChange={(v) => setF((p) => ({ ...p, ...v }))} />
      </Section>

      <Section title="Files">
        <p className="text-sm text-muted">Drop the files here and they upload to the right Drive folder when you add them. Or paste Drive links, one entry per set of dimensions{carousel ? ", with a link for each slide" : ""}.</p>
        <div
          onDragOver={(e) => { e.preventDefault(); setOver(true); }} onDragLeave={() => setOver(false)}
          onDrop={(e) => { e.preventDefault(); setOver(false); void addLocal([...e.dataTransfer.files]); }}
          className={`flex flex-col items-center gap-2 rounded-tight border border-dashed p-6 text-center text-sm ${over ? "border-brand bg-brand/10" : "border-line bg-n-100"}`}>
          <UploadCloud aria-hidden className="size-6 text-n-500" />
          <p className="m-0 text-ink">{intake.working ? "Reading files…" : carousel ? "Drop the slides here, in order" : "Drop files here"}</p>
          <div className="flex flex-wrap justify-center gap-2">
            <button type="button" onClick={() => pick.current?.click()} className="btn btn-sm btn-secondary">Choose files</button>
            <button type="button" onClick={() => pickFolder.current?.click()} className="btn btn-sm btn-secondary"><FolderOpen aria-hidden /> Choose a folder</button>
          </div>
          <input ref={pick} type="file" multiple hidden onChange={(e) => { void addLocal([...(e.target.files ?? [])]); e.target.value = ""; }} />
          <input ref={pickFolder} type="file" multiple hidden {...{ webkitdirectory: "" }} onChange={(e) => { void addLocal([...(e.target.files ?? [])]); e.target.value = ""; }} />
          <div className="mt-2 flex w-full max-w-lg items-center gap-2">
            <input value={folderLink} onChange={(e) => setFolderLink(e.target.value)} placeholder="Or paste a Drive folder link to add everything in it" aria-label="Drive folder link" className={control} />
            <button type="button" onClick={addFromFolder} disabled={!folderLink.trim() || intake.working} className="btn btn-md btn-secondary shrink-0">Add folder</button>
          </div>
          {intake.error && <p role="alert" className="m-0 text-xs text-red-700">{intake.error}</p>}
        </div>
        {routable && route && ("error" in route
          ? <p role="alert" className="text-xs text-red-700">{route.error}</p>
          : <p className="text-xs text-muted">Local files upload to <span className="font-medium text-ink">{route.path.join(" / ")}</span>{route.missed.length > 0 && ` (no ${route.missed.join(" or ").toLowerCase()} folder yet, so they stop there; sort them from Drive afterwards)`}.</p>)}
        <div className="space-y-6">
          {files.map((file, i) => {
            const slides = slideCount(f);
            const problems = ready ? [...new Set(expandSlides(f, file).flatMap((x) => checkFile(f, { ...x, link: x.link || (file.blob || file.blobs ? "pending" : "") })))].filter((p) => !(!file.size && p.startsWith("Size")) && !(!file.link && !file.size && p.startsWith("Add the Drive"))) : [];
            return (
              <fieldset key={i} className="space-y-4 rounded-tight border border-line p-4">
                <legend className="flex items-center gap-2 px-2 text-sm font-medium">File {i + 1}
                  {files.length > 1 && <button type="button" aria-label={`Remove file ${i + 1}`} onClick={() => setFiles((p) => p.filter((_, j) => j !== i))} className="btn btn-sm btn-ghost"><X aria-hidden /></button>}
                </legend>
                <div className="space-y-4">
                  <SizeFields size={file.size} onChange={(size) => setFile(i, { size })} />
                </div>
                {file.blob && <p className="text-sm text-ink">{file.blob.name} <span className="text-muted">· {mb(file.blob.size)}, uploads to Drive when you add</span></p>}
                {file.blobs && <ol className="m-0 list-none space-y-0 p-0 text-sm text-ink">{file.blobs.map((b, k) => <li key={b.name}>Slide {k + 1}: {b.name} <span className="text-muted">· {mb(b.size)}</span></li>)}</ol>}
                {file.blob || file.blobs ? null : slides > 0 ? Array.from({ length: slides }, (_, k) => (
                  <Field key={k} label={`Slide ${k + 1} Drive link`} icon={<DriveIcon className="size-4 shrink-0" />}>
                    <input value={file.slideLinks?.[k] ?? ""} onChange={(e) => setFile(i, { slideLinks: Array.from({ length: slides }, (_, j) => (j === k ? e.target.value : file.slideLinks?.[j] ?? "")) })} placeholder="https://drive.google.com/file/d/…" className={control} />
                  </Field>
                )) : <Field label="Drive link to the file" icon={<DriveIcon className="size-4 shrink-0" />}><input value={file.link} onChange={(e) => setFile(i, { link: e.target.value })} placeholder="https://drive.google.com/file/d/…" className={control} /></Field>}
                {video && <Field label="Drive link to the captions (SRT)" hint="Optional" icon={<DriveIcon className="size-4 shrink-0" />}><input value={file.srtLink ?? ""} onChange={(e) => setFile(i, { srtLink: e.target.value })} className={control} /></Field>}
                {ready && file.size && <p className="break-all text-xs text-muted">File name: <span className="text-ink">{fileName(f, expandSlides(f, file)[0])}{slides > 1 && ` (and ${slides - 1} more, one per slide)`}</span></p>}
                {problems.length > 0 && <p className="text-xs text-red-700">{problems.join(" ")}</p>}
              </fieldset>
            );
          })}
        </div>
        <button type="button" onClick={() => setFiles((p) => [...p, emptyFile()])} className="btn btn-sm btn-ghost"><Plus aria-hidden /> Add another file</button>
      </Section>

      {progress && <div role="status" className="space-y-2 text-sm text-muted"><p className="m-0">Uploading to Drive, {progress.label}</p><div className="h-2 overflow-hidden rounded-round bg-line"><div className="h-full rounded-round bg-brand" style={{ width: `${progress.pct}%` }} /></div></div>}
      {state.errors.length > 0 && <ul role="alert" className="space-y-2 text-sm text-red-700">{state.errors.map((e) => <li key={e}>{e}</li>)}</ul>}
      {state.done && <p role="status" className="text-sm text-muted">Added {state.done.length} {state.done.length === 1 ? "ad" : "ads"}: {state.done.join(", ")}. {state.done.length === 1 ? "It is" : "They are"} in the Ad gallery now.{!state.sheetError && " Added to the DAM sheet."}</p>}
      {state.sheetError && <p role="alert" className="text-sm text-red-700">Saved in Ad Studio, but not added to the DAM sheet: {state.sheetError}</p>}
      <div className="flex flex-wrap items-center gap-4">
        <button type="submit" disabled={state.working} className="btn btn-md btn-primary">{state.working && <LoaderCircle className="animate-spin" aria-hidden />} {progress ? "Uploading…" : "Add to the library"}</button>
        <p className="min-w-0 break-all text-xs text-muted">{ready && <>Ad name: <span className="font-medium text-ink">{adName(f)}</span></>}</p>
      </div>
    </form>
  );
}
