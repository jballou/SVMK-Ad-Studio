import { describe, expect, it } from "vitest";
import { routeFolder, type Folder } from "./drive-route";

const tree: Record<string, Folder[]> = {
  ss: [{ id: "genbiz", name: "GenBiz" }, { id: "hr", name: "HR&OPS" }, { id: "org", name: "To Organize" }],
  genbiz: [{ id: "li", name: "LinkedIn" }, { id: "ttd", name: "TTD" }, { id: "gorg", name: "To Organize" }],
  li: [{ id: "aw", name: "Awareness" }, { id: "up", name: "Upsell/Reengage" }, { id: "int", name: "Interest" }],
  ttd: [{ id: "ba", name: "Brand Awareness" }],
  hr: [],
};
const list = async (id: string) => tree[id] ?? [];
const roots = { SS: "ss", SCS: undefined };
const f = { ssScs: "SS", icp: "Gen Biz", platform: "LI", funnel: "Interest" };

describe("routeFolder", () => {
  it("walks ICP, platform and funnel", async () => {
    const r = await routeFolder(f, roots, list);
    expect(r).toEqual({ path: ["SS", "GenBiz", "LinkedIn", "Interest"], folderId: "int", missed: [] });
  });
  it("uses the names each platform's folders use", async () => {
    expect((await routeFolder({ ...f, funnel: "Brand Awareness" }, roots, list)).folderId).toBe("aw");
    expect((await routeFolder({ ...f, funnel: "Upsell" }, roots, list)).folderId).toBe("up");
    expect((await routeFolder({ ...f, platform: "TTD", funnel: "Brand Awareness" }, roots, list)).folderId).toBe("ba");
  });
  it("falls back to To Organize where a level has no folder", async () => {
    const r = await routeFolder({ ...f, platform: "Reddit" }, roots, list);
    expect(r).toMatchObject({ path: ["SS", "GenBiz", "To Organize"], folderId: "gorg", missed: ["Platform", "Funnel stage"] });
    expect((await routeFolder({ ...f, icp: "B2P" }, roots, list))).toMatchObject({ path: ["SS", "To Organize"], folderId: "org" });
  });
  it("stays put when there is nowhere to fall back to", async () => {
    expect(await routeFolder({ ...f, icp: "HR&Ops", platform: "LI" }, roots, list)).toMatchObject({ path: ["SS", "HR&OPS"], folderId: "hr", missed: ["Platform", "Funnel stage"] });
  });
  it("needs a root for the audience", async () => {
    await expect(routeFolder({ ...f, ssScs: "SCS" }, roots, list)).rejects.toThrow(/SCS/);
  });
});
