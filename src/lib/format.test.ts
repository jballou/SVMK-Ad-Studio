import { describe, expect, it } from "vitest";
import { fmtLaunch } from "./format";

describe("fmtLaunch", () => {
  it("shows only month and year when the day isn't known", () => {
    expect(fmtLaunch("2025-04-01", true)).toBe("Apr 2025");
    expect(fmtLaunch("2025-04-01T00:00:00.000Z", true)).toBe("Apr 2025");
  });
  it("keeps the full date otherwise, including a real launch on the 1st", () => {
    expect(fmtLaunch("2026-08-10")).toBe("Aug 10, 2026");
    expect(fmtLaunch("2026-08-01")).toBe("Aug 1, 2026");
    expect(fmtLaunch(undefined)).toBe("—");
  });
});
