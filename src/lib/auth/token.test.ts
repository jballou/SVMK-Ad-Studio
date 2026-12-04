import { describe, expect, it } from "vitest";
import { signSession, verifySession } from "./token";

const u = { name: "Ada Lovelace", email: "ada@surveymonkey.com" };

describe("signed session", () => {
  it("round-trips", () => {
    expect(verifySession(signSession(u))).toMatchObject(u);
  });
  it("rejects edits, other signatures and junk", () => {
    const t = signSession(u);
    const [v, , sig] = t.split(".");
    const forged = Buffer.from(JSON.stringify({ ...u, email: "boss@surveymonkey.com", exp: 9e9 })).toString("base64url");
    expect(verifySession(`${v}.${forged}.${sig}`)).toBeNull();
    expect(verifySession(`${t}x`)).toBeNull();
    expect(verifySession("v1.a.b.c")).toBeNull();
    expect(verifySession(JSON.stringify(u))).toBeNull();
    expect(verifySession(undefined)).toBeNull();
  });
  it("expires", () => {
    const t = signSession(u, Date.now() - 1000 * 60 * 60 * 24 * 60);
    expect(verifySession(t)).toBeNull();
  });
});
