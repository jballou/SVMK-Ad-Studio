import { describe, expect, it } from "vitest";
import { activeCaption, toCaptions } from "./captions";

const caps = [{ start: 0, end: 2, text: "a" }, { start: 2, end: 4, text: "b" }, { start: 6, end: 8, text: "c" }];

describe("captions", () => {
  it("finds the one being spoken", () => {
    expect(activeCaption(caps, -1)).toBe(-1);
    expect(activeCaption(caps, 0)).toBe(0);
    expect(activeCaption(caps, 3.9)).toBe(1);
    expect(activeCaption(caps, 5)).toBe(1);
    expect(activeCaption(caps, 99)).toBe(2);
    expect(activeCaption([], 1)).toBe(-1);
  });
  it("cleans segments", () => {
    expect(toCaptions([{ start: 3, end: 4, text: " two  words " }, { start: 0, end: 1, text: "first" }, { start: 1, end: 2, text: "  " }, { text: "x" }, null])).toEqual([
      { start: 0, end: 1, text: "first" }, { start: 3, end: 4, text: "two words" },
    ]);
    expect(toCaptions("nope")).toEqual([]);
  });
});
