"use client";

import { useId, useState, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { LoaderCircle, Plus, X } from "lucide-react";
import { DriveIcon } from "@/components/ads/DriveIcon";
import { Combobox, type ComboOption } from "@/components/ui/combobox";
import { ContentTagPicker } from "@/components/settings/ContentTagPicker";
import type { ContentTag } from "@/lib/content-tags/parse";
import { LaunchDatePicker } from "@/components/settings/LaunchDatePicker";
import { createAssetsAction } from "@/app/actions";
import { OPTIONS, PLATFORM_LABELS, adName, checkFields, checkFile, expandSlides, fileName, hasLength, slideCount, isCarousel, isVideo, joinFormat, splitFormat, type AssetFields, type AssetFile } from "@/lib/assets/naming";

const control = "h-10 w-full rounded-tight border border-line bg-white px-4 text-sm text-ink placeholder:text-n-500 focus-visible:border-brand";
const blank: AssetFields = { ssScs: "", icp: "", geo: "", platform: "", funnel: "", format: "", contentTag: "", creativeName: "", month: "", year: String(new Date().getFullYear()), campaign: "", status: "Live" };
const emptyFile = (): AssetFile => ({ size: "", link: "" });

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
      <legend className="sr-only">Size in pixels</legend>
      <span aria-hidden className={`${labelBox} text-sm font-medium text-ink`}>Size<span className="text-xs font-normal text-muted">Pixels</span></span>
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
  const [files, setFiles] = useState<AssetFile[]>([emptyFile()]);
  const [state, setState] = useState<{ working: boolean; errors: string[]; done?: string[]; sheetError?: string }>({ working: false, errors: [] });
  const set = (k: keyof AssetFields) => (v: string) => setF((p) => ({ ...p, [k]: v }));
  const setFile = (i: number, patch: Partial<AssetFile>) => setFiles((p) => p.map((x, j) => (j === i ? { ...x, ...patch } : x)));
  const { kind, length } = splitFormat(f.format);
  const carousel = isCarousel(f.format), video = isVideo(f.format);
  const ready = checkFields(f).length === 0;

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setState({ working: true, errors: [] });
    const r = await createAssetsAction(f, files.flatMap((x) => expandSlides(f, x)).map(({ slideLinks, ...x }) => { void slideLinks; return x; }));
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
        <p className="text-sm text-muted">One entry per size{carousel ? ", with a Drive link for each slide" : ""}. Enter each size as width and height in pixels.</p>
        <div className="space-y-6">
          {files.map((file, i) => {
            const slides = slideCount(f);
            const problems = ready ? [...new Set(expandSlides(f, file).flatMap((x) => checkFile(f, x)))].filter((p) => !(!file.size && p.startsWith("Size")) && !(!file.link && !file.size && p.startsWith("Add the Drive"))) : [];
            return (
              <fieldset key={i} className="space-y-4 rounded-tight border border-line p-4">
                <legend className="flex items-center gap-2 px-2 text-sm font-medium">File {i + 1}
                  {files.length > 1 && <button type="button" aria-label={`Remove file ${i + 1}`} onClick={() => setFiles((p) => p.filter((_, j) => j !== i))} className="btn btn-sm btn-ghost"><X aria-hidden /></button>}
                </legend>
                <div className="space-y-4">
                  <SizeFields size={file.size} onChange={(size) => setFile(i, { size })} />
                </div>
                {slides > 0 ? Array.from({ length: slides }, (_, k) => (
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

      {state.errors.length > 0 && <ul role="alert" className="space-y-2 text-sm text-red-700">{state.errors.map((e) => <li key={e}>{e}</li>)}</ul>}
      {state.done && <p role="status" className="text-sm text-muted">Added {state.done.length} {state.done.length === 1 ? "ad" : "ads"}: {state.done.join(", ")}. {state.done.length === 1 ? "It is" : "They are"} in the Ad gallery now.{!state.sheetError && " Added to the DAM sheet."}</p>}
      {state.sheetError && <p role="alert" className="text-sm text-red-700">Saved in Ad Studio, but not added to the DAM sheet: {state.sheetError}</p>}
      <div className="flex flex-wrap items-center gap-4">
        <button type="submit" disabled={state.working} className="btn btn-md btn-primary">{state.working && <LoaderCircle className="animate-spin" aria-hidden />} Add to the library</button>
        <p className="min-w-0 break-all text-xs text-muted">{ready && <>Ad name: <span className="font-medium text-ink">{adName(f)}</span></>}</p>
      </div>
    </form>
  );
}
