import { describe, expect, it } from "vitest";
import { SEED_ADMINS, atLeast, isRole } from "./roles";

describe("roles", () => {
  it("ranks viewer < contributor < admin", () => {
    expect(atLeast("viewer", "contributor")).toBe(false);
    expect(atLeast("contributor", "contributor")).toBe(true);
    expect(atLeast("admin", "contributor")).toBe(true);
    expect(atLeast("contributor", "admin")).toBe(false);
    expect(atLeast(undefined, "viewer")).toBe(false);
  });
  it("validates role names and seeds seven admins", () => {
    expect(isRole("admin") && isRole("viewer") && !isRole("editor")).toBe(true);
    expect(SEED_ADMINS).toHaveLength(7);
    expect(SEED_ADMINS.every((e) => e === e.toLowerCase() && e.endsWith("@surveymonkey.com"))).toBe(true);
  });
});
