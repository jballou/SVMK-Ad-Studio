import { describe, expect, it } from "vitest";
import { keywordList, parseTagTab, searchTags } from "./parse";

const HEAD = ["Category", "Unique Identifier ", "Topic", "Description ", "Keywords (Must Use)", "LP", "Type", "Message Tier", "Messaging Pillar", "ICP", "SS/SCS ", "Funnel", "Geo"];

describe("parseTagTab", () => {
  it("reads a tab and ties the fields to their headings", () => {
    const rows = [HEAD, ["Social Proof", "100", "Trusted Fortune 500", "Trusted by 95% of the Fortune 500.", "95% of the Fortune 500", "Home", "Brand/Scale", "Primary", "Powerful", "All", "All", "M/BOF", "All"]];
    expect(parseTagTab("Brand", rows)).toEqual([{ id: "100", source: "Brand", category: "Social Proof", topic: "Trusted Fortune 500", description: "Trusted by 95% of the Fortune 500.", keywords: "95% of the Fortune 500", lp: "Home", type: "Brand/Scale", tier: "Primary", pillar: "Powerful", icp: "All", ssScs: "All", funnel: "M/BOF", geo: "All" }]);
  });
  it("finds a header that has a blank row above it (the Feature tab) and takes column E for keywords", () => {
    const rows = [[], ["Category", "Unique Identifier ", "Topic", "Description ", "Keywords ", "LP", "Type"], ["AI Analysis ", "500", "AI Analysis General", "desc", "Insights, AI", "AI Survey Analysis", "Feature"]];
    const [t] = parseTagTab("Feature", rows);
    expect(t.keywords).toBe("Insights, AI");
    expect(keywordList(t)).toEqual(["Insights", "AI"]);
    expect(t.category).toBe("AI Analysis");
  });
  it("skips rows without a number or topic, repeats, and tabs without the headings", () => {
    const rows = [HEAD, ["x", "", "No id"], ["x", "7", ""], ["x", "7", "First"], ["x", "7", "Again"]];
    expect(parseTagTab("Brand", rows).map((t) => t.topic)).toEqual(["First"]);
    expect(parseTagTab("Brand", [["a", "b"]])).toEqual([]);
  });
});

describe("searchTags", () => {
  const tags = parseTagTab("Product", [HEAD,
    ["Surveys", "300", "Surveys General", "Build custom surveys", "Survey", "", "Product"],
    ["Surveys", "302", "Surveys Speed", "Build surveys in 60 seconds", "Survey, Fast", "", "Product"],
    ["Brand", "100", "Trusted Fortune 500", "Trusted by 95% of the Fortune 500.", "95% of the Fortune 500", "", "Brand/Scale"]]);
  it("matches on every word, in keywords, topic, description or number", () => {
    expect(searchTags(tags, "fast").map((t) => t.id)).toEqual(["302"]);
    expect(searchTags(tags, "fortune 95").map((t) => t.id)).toEqual(["100"]);
    expect(searchTags(tags, "30").map((t) => t.id)).toEqual(["300", "302"]);
    expect(searchTags(tags, "zzz")).toEqual([]);
  });
  it("shows the first few with no query", () => { expect(searchTags(tags, "", 2)).toHaveLength(2); });
});
