import { describe, expect, it } from "vitest";
import { dummySiteStats } from "./dummy-stats";

describe("dummySiteStats", () => {
  it("is stable per page and sensible", () => {
    const a = dummySiteStats("abc", 5, 0);
    expect(dummySiteStats("abc", 5, 0)).toEqual(a);
    expect(dummySiteStats("xyz", 5, 0)).not.toEqual(a);
    expect(a.pageViews).toBeGreaterThanOrEqual(a.traffic);
    expect(a.bounceRate).toBeGreaterThan(0);
    expect(a.bounceRate).toBeLessThan(100);
    expect(a.signups).toBeLessThan(a.traffic);
  });
  it("follows real clicks when there are some", () => {
    expect(dummySiteStats("abc", 5, 10000).traffic).toBeLessThanOrEqual(10000);
  });
});
