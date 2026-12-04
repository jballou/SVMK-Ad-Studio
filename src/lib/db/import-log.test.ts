import { describe, expect, it } from "vitest";
import { daysBetween, freshness } from "./import-log";

describe("data freshness", () => {
  it("warns at 14 days and goes stale at 29", () => {
    expect([0, 13, 14, 28, 29, 90].map(freshness)).toEqual(["fresh", "fresh", "warn", "warn", "stale", "stale"]);
    expect(daysBetween("2026-11-14", "2026-12-03")).toBe(19);
  });
});
