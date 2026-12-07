import { describe, expect, it } from "vitest";
import { creativeName } from "./names";

describe("creativeName", () => {
  it("is the creative's name, without the content tag the ad name starts with", () => {
    expect(creativeName({ conceptKey: "DodgeballStory" })).toBe("DodgeballStory");
    expect(creativeName({ conceptKey: "368MissingPieces", contentTag: "368" })).toBe("MissingPieces");
    expect(creativeName({ conceptKey: "KnowItAll", contentTag: "502" })).toBe("KnowItAll");
    expect(creativeName({ conceptKey: "368", contentTag: "368" })).toBe("368");
  });
});
