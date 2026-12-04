import { describe, expect, it } from "vitest";
import { decodeSession, encodeSession, initials, validateSignIn } from "./session";

describe("sign-in", () => {
  it("accepts a surveymonkey.com email and tidies the input", () => {
    expect(validateSignIn("  Ada  Lovelace ", " Ada@SurveyMonkey.com ")).toEqual({ ok: true, user: { name: "Ada Lovelace", email: "ada@surveymonkey.com" } });
  });
  it("rejects other domains, lookalikes and blanks", () => {
    expect(validateSignIn("Ada", "ada@gmail.com").ok).toBe(false);
    expect(validateSignIn("Ada", "ada@surveymonkey.com.evil.io").ok).toBe(false);
    expect(validateSignIn("Ada", "ada@notsurveymonkey.com").ok).toBe(false);
    expect(validateSignIn("", "ada@surveymonkey.com").ok).toBe(false);
  });
  it("round-trips the cookie and survives junk", () => {
    const u = { name: "Zoë O'Neil", email: "z@surveymonkey.com" };
    expect(decodeSession(encodeSession(u))).toEqual(u);
    expect(decodeSession(encodeURIComponent(encodeSession(u)))).toEqual(u);
    expect(decodeSession("%E0%A4%A")).toBeNull();
    expect(decodeSession(undefined)).toBeNull();
  });
  it("makes initials", () => {
    expect(initials("Jarrod Ballou")).toBe("JB");
    expect(initials("Cher")).toBe("C");
  });
});
