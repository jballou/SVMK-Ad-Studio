import { describe, expect, it } from "vitest";
import { parseAmplitudeExport, sitePath } from "./amplitude";
import { lpSitePath } from "./links";

const csv = `"https://app.amplitude.com/x"
"Totals"
"page viewed","[Amplitude] Page Path","filter"

"[Amplitude] Page Path","2026-09-05","2026-09-06"
"/welcome/home/","3","0"
"/welcome/home","2","4"
"/learn/x/","0","0"
`;

describe("amplitude export", () => {
  it("reads the metric, merges spellings and drops zeros", () => {
    const r = parseAmplitudeExport(csv);
    if ("error" in r) throw new Error(r.error);
    expect(r.metric).toBe("views");
    expect(r.rows).toEqual([{ path: "/welcome/home", day: "2026-09-05", value: 5 }, { path: "/welcome/home", day: "2026-09-06", value: 4 }]);
    expect(r.paths).toBe(2);
  });
  it("rejects other files and unknown events", () => {
    expect("error" in parseAmplitudeExport("a,b\n1,2")).toBe(true);
    expect("error" in parseAmplitudeExport(csv.replace('"page viewed"', '"clicked thing"'))).toBe(true);
  });
  it("matches landing page urls to paths", () => {
    expect(sitePath("/Welcome/Home/?a=1")).toBe("/welcome/home");
    expect(lpSitePath("https://www.surveymonkey.com/welcome/home/")).toBe("/welcome/home");
    expect(lpSitePath("https://prod.smassets.net/a.pdf")).toBeNull();
  });
});
