"use client";

import { useId, useState, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { LoaderCircle, Plus, X } from "lucide-react";
import { Combobox, type ComboOption } from "@/components/ui/combobox";
import { LaunchDatePicker } from "@/components/settings/LaunchDatePicker";
import { createAssetsAction } from "@/app/actions";
import { OPTIONS, adName, checkFields, checkFile, fileName, isCarousel, isVideo, type AssetFields, type AssetFile } from "@/lib/assets/naming";

const control = "h-10 w-full rounded-tight border border-line bg-white px-4 text-sm text-ink placeholder:text-n-500 focus-visible:border-brand focus-visible:outline-2 focus-visible:outline-brand/30";
const blank: AssetFields = { ssScs: "", icp: "", geo: "", platform: "", funnel: "", format: "", contentTag: "", creativeName: "", month: "", year: String(new Date().getFullYear()), campaign: "", status: "Live" };
const emptyFile = (): AssetFile => ({ size: "", link: "" });

function Field({ label, hint, children, htmlFor }: { label: string; hint?: string; children: ReactNode; htmlFor?: string }) {
  return (
    <div className="space-y-2">
      <label htmlFor={htmlFor} className="block text-sm font-medium text-ink">{label}{hint && <span className="ml-2 text-xs font-normal text-muted">{hint}</span>}</label>
      {children}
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
    <fieldset className="space-y-2">
      <legend className="block text-sm font-medium text-ink">Size<span className="ml-2 text-xs font-normal text-muted">Pixels</span></legend>
      <div className="grid grid-cols-2 gap-4">
        {([["W", "Width", wId, w, (v: string) => join(digits(v), h)], ["H", "Height", hId, h, (v: string) => join(w, digits(v))]] as const).map(([abbr, name, id, value, set]) => (
          <label key={id} htmlFor={id} className="relative block">
            <span aria-hidden className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-sm text-n-500">{abbr}</span>
            <span className="sr-only">{name} in pixels</span>
            <input id={id} type="number" inputMode="numeric" pattern="[0-9]*" min={1} step={1} value={value} onChange={(e) => set(e.target.value)} placeholder={abbr === "W" ? "1200" : "628"} className={`${control} pl-10 ${spin}`} />
          </label>
        ))}
      </div>
    </fieldset>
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
export function AssetForm({ campaigns }: { campaigns: ComboOption[] }) {
  const router = useRouter();
  const ids = { tag: useId(), name: useId(), campaign: useId() };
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
    <form onSubmit={submit} className="mx-auto max-w-2xl space-y-8">
      <Section title="Campaign">
        <Field label="Campaign" htmlFor={ids.campaign}>
          <Combobox id={ids.campaign} value={f.campaign} onChange={set("campaign")} options={campaigns} placeholder="Search campaigns or type a new one" className={control} />
        </Field>
        <Choice label="Status" value={f.status} onChange={set("status")} options={OPTIONS.status} />
      </Section>

      <Section title="Audience and placement">
        <Choice label="SS or SCS" value={f.ssScs} onChange={set("ssScs")} options={OPTIONS.ssScs} />
        <Choice label="Geo" value={f.geo} onChange={set("geo")} options={OPTIONS.geo} />
        <Select label="ICP" value={f.icp} onChange={set("icp")} options={OPTIONS.icp} />
        <Select label="Platform" value={f.platform} onChange={set("platform")} options={OPTIONS.platform} />
        <Select label="Funnel stage" value={f.funnel} onChange={set("funnel")} options={OPTIONS.funnel} />
        <Select label="Format" value={f.format} onChange={set("format")} options={OPTIONS.format} />
      </Section>

      <Section title="Creative">
        <Field label="Creative name" hint="Letters and numbers, no spaces" htmlFor={ids.name}>
          <input id={ids.name} value={f.creativeName} onChange={(e) => set("creativeName")(e.target.value.replace(/\s+/g, ""))} placeholder="IntuitiveMeetsPowerful" className={control} />
        </Field>
        <Field label="Content tag" hint="Optional, numbers only" htmlFor={ids.tag}>
          <input id={ids.tag} value={f.contentTag} onChange={(e) => set("contentTag")(e.target.value)} inputMode="numeric" placeholder="368" className={control} />
        </Field>
        <LaunchDatePicker label="Launch date" value={{ month: f.month, year: f.year, day: f.day ?? "" }} onChange={(v) => setF((p) => ({ ...p, ...v }))} />
      </Section>

      <Section title="Files">
        <p className="text-sm text-muted">One entry per size{carousel ? " and slide" : ""}. Enter each size as width and height in pixels.</p>
        <div className="space-y-6">
          {files.map((file, i) => {
            const problems = ready ? checkFile(f, file).filter((p) => !(!file.size && p.startsWith("Size")) && !(!file.link && !file.size && p.startsWith("Add the Drive"))) : [];
            return (
              <fieldset key={i} className="space-y-4 rounded-tight border border-line p-4">
                <legend className="flex items-center gap-2 px-2 text-sm font-medium">File {i + 1}
                  {files.length > 1 && <button type="button" aria-label={`Remove file ${i + 1}`} onClick={() => setFiles((p) => p.filter((_, j) => j !== i))} className="btn btn-sm btn-ghost"><X aria-hidden /></button>}
                </legend>
                <div className="grid gap-4 sm:grid-cols-2">
                  <SizeFields size={file.size} onChange={(size) => setFile(i, { size })} />
                  {carousel && <Select label="Slide" value={file.slide ?? ""} onChange={(v) => setFile(i, { slide: v })} options={OPTIONS.slide} />}
                </div>
                <Field label="Drive link to the file"><input value={file.link} onChange={(e) => setFile(i, { link: e.target.value })} placeholder="https://drive.google.com/file/d/…" className={control} /></Field>
                {video && <Field label="Drive link to the captions (SRT)" hint="Optional"><input value={file.srtLink ?? ""} onChange={(e) => setFile(i, { srtLink: e.target.value })} className={control} /></Field>}
                {ready && file.size && <p className="break-all text-xs text-muted">File name: <span className="text-ink">{fileName(f, file)}</span></p>}
                {problems.length > 0 && <p className="text-xs text-red-700">{problems.join(" ")}</p>}
              </fieldset>
            );
          })}
        </div>
        <button type="button" onClick={() => setFiles((p) => [...p, { ...emptyFile(), slide: carousel ? OPTIONS.slide[Math.min(p.length, 8)] : undefined }])} className="btn btn-sm btn-ghost"><Plus aria-hidden /> Add another file</button>
      </Section>

      {state.errors.length > 0 && <ul role="alert" className="space-y-2 text-sm text-red-700">{state.errors.map((e) => <li key={e}>{e}</li>)}</ul>}
      {state.done && <p role="status" className="text-sm text-muted">Added {state.done.length} {state.done.length === 1 ? "ad" : "ads"}: {state.done.join(", ")}. {state.done.length === 1 ? "It is" : "They are"} in the Ad gallery now.</p>}
      <div className="flex flex-wrap items-center justify-between gap-4 border-t border-line pt-6">
        <p className="min-w-0 break-all text-xs text-muted">{ready ? <>Ad name: <span className="font-medium text-ink">{adName(f)}</span></> : "Answer the questions above to see the names."}</p>
        <button type="submit" disabled={state.working} className="btn btn-md btn-primary">{state.working && <LoaderCircle className="animate-spin" aria-hidden />} Add to the library</button>
      </div>
    </form>
  );
}
