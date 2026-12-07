import { describe, expect, it } from "vitest";
import { convKey, headlineTotal } from "./conversions";
import { creativeKey, periodOf, ReportBuilder, toDay } from "./readers";

const build = (rows: string[][], name = "") => { const b = new ReportBuilder(name); rows.forEach((r) => b.push(r)); return b.finish(); };

describe("dates and granularity", () => {
  it("reads the date formats the platforms use", () => {
    expect(["2026/01/05", "1/5/2026", "1/5/26", "2026-01-05", "46027"].map(toDay)).toEqual(["2026-01-05", "2026-01-05", "2026-01-05", "2026-01-05", "2026-01-05"]);
  });
  it("tells daily, weekly, monthly and quarterly breakdowns apart", () => {
    expect(periodOf(["2026-01-01", "2026-01-02", "2026-01-03", "2026-01-05"])).toBe("daily");
    expect(periodOf(["2026-01-05", "2026-01-12", "2026-01-19"])).toBe("weekly");
    expect(periodOf(["2026-01-01", "2026-02-01", "2026-03-01"])).toBe("monthly");
    expect(periodOf(["2026-01-01", "2026-04-01", "2026-07-01"])).toBe("quarterly");
  });
});

describe("names and conversion types", () => {
  it("splits a creative name into its ad name and size or length", () => {
    expect(creativeKey("SVMK_DV360_YouTube_US_Core__Brand_Google_Bumper_DecisionTime082025_6s")).toMatchObject({ adName: "DecisionTime082025", suffix: "6s", key: "DecisionTime082025_6s" });
    expect(creativeKey("SVMK_TTD_Display_US_Html5_502505FunnyBusiness102025_160x600")?.adName).toBe("502505FunnyBusiness102025");
    expect(creativeKey("no month here_160x600")).toBeNull();
  });
  it("maps each platform's name for an event to one type and counts only sign-ups and paid as the headline", () => {
    expect(["Free Signup", "SVMK Free Sign-Up", "Paid First Time", "New Paid Signup - USD", "Paid Returning", "Repeat Paid Signup", "SVMK Paid Sign-Up", "MQL_1d", "Enterprise Lead", "Homepage"].map(convKey))
      .toEqual(["free_signup", "free_signup", "paid_new", "paid_new", "paid_repeat", "paid_repeat", "paid_signup", "mql", "enterprise_lead", "homepage_visit"]);
    expect(headlineTotal({ free_signup: 5, paid_new: 2, mql: 4, homepage_visit: 90 })).toBe(7);
  });
});

describe("ReportBuilder", () => {
  it("reads a DV360 YouTube export: slash dates, cost and complete views, footer ignored, rows summed per creative and day", () => {
    const h = ["Advertiser Currency", "Insertion Order", "Date", "YouTube Ad", "Revenue (Adv Currency)", "Impressions", "Clicks", "Complete Views (Video)", "TrueView: Views"];
    const a = "SVMK_DV360_YouTube_US_Core_Google_Bumper A_Bumper_DecisionTime082025_6s", b = "SVMK_DV360_YouTube_US_Core_Google_Bumper B_Bumper_DecisionTime082025_6s";
    const r = build([["YouTube LJ"], ["USD", "IO", "2026/01/01", a, "1.5", "100", "2", "40", "0"].map(String), h, ["USD", "IO", "2026/01/01", a, "1.5", "100", "2", "40", "0"], ["USD", "IO", "2026/01/01", b, "2", "50", "1", "10", "0"], ["USD", "IO", "2026/01/02", a, "1", "10", "0", "5", "0"], ["Total", "", "", "", "9", "", "", "", ""]]);
    expect(r).toMatchObject({ platform: "youtube", kind: "performance" });
    expect(r.rows).toHaveLength(2);
    expect(r.rows[0]).toMatchObject({ adName: "DecisionTime082025_6s", day: "2026-01-01", spend: 3.5, impressions: 150, clicks: 3, videoCompletions: 50 });
  });

  it("reads a YouTube conversion report: report date, activity types, conversion-only rows", () => {
    const r = build([["YouTube LJ Sheet"], ["Date/Time Generated", "12/2/26 3:12 PM"], ["Date", "Activity", "DV360 Insertion Order", "Placement", "Total Conversions", "Total Revenue"],
      ["2026-01-01", "Core: Free Signup", "IO", "SVMK_x_Bumper_DecisionTime082025_15s", "2", "0"], ["2026-01-02", "Core: New Paid Signup", "IO", "SVMK_x_Bumper_DecisionTime082025_15s", "1", "0"], ["2026-01-03", "Core: Free Signup", "IO", "SVMK_x_Bumper_DecisionTime082025_15s", "1", "0"]]);
    expect(r).toMatchObject({ platform: "youtube", kind: "conversions", asOf: "2026-12-02" });
    expect(r.rows[0]).toMatchObject({ day: "2026-01-01", impressions: 0, conversions: 2, conv: { free_signup: 2 } });
  });

  it("reads Trade Desk: serial dates, one attribution variant, the report date from the file name", () => {
    const h = ["Advertiser Currency Code", "Ad Group", "Campaign", "Creative", "Date", "Impressions", "Clicks", "Advertiser Cost (Adv Currency)",
      "SVMK Free Sign-Up - t4gud3b - IdentityAlliance - Total Click + View Conversions", "SVMK Free Sign-Up - t4gud3b - IdentityAllianceWithHousehold - Total Click + View Conversions", "Homepage - gbbl96d - IdentityAlliance - Total Click + View Conversions"];
    const c = "SVMK_TTD_Display_US_EN_Core__Brand_Html5_OurFocus082025_160x600";
    const r = build([h, ["USD", "g1", "c", c, "46027", "1000", "3", "12.5", "2", "9", "7"], ["USD", "g2", "c", c, "46027", "500", "1", "2.5", "1", "5", "3"], ["USD", "g1", "c", c, "46028", "100", "0", "1", "0", "0", "0"], ["USD", "g1", "c", c, "46029", "100", "0", "1", "0", "0", "0"]], "Progo Sheet 12_1_2026 4_46_54 PM_x.xlsx");
    expect(r).toMatchObject({ platform: "ttd", asOf: "2026-12-01" });
    expect(r.rows[0]).toMatchObject({ adName: "OurFocus082025_160x600", day: "2026-01-05", spend: 15, impressions: 1500, conversions: 3, conv: { free_signup: 3, homepage_visit: 10 } });
  });

  it("accepts monthly and weekly reports as such, rather than refusing them", () => {
    const h = ["Advertiser Currency", "Insertion Order", "Date", "YouTube Ad", "Revenue (Adv Currency)", "Impressions", "Clicks", "Complete Views (Video)", "TrueView: Views"];
    const a = "SVMK_x_DecisionTime082025_6s";
    const r = build([h, ["USD", "IO", "2026/01/01", a, "1", "1", "0", "0", "0"], ["USD", "IO", "2026/02/01", a, "1", "1", "0", "0", "0"], ["USD", "IO", "2026/03/01", a, "1", "1", "0", "0", "0"]]);
    expect(r).toMatchObject({ period: "monthly", platform: "youtube" });
    const w = build([h, ["USD", "IO", "2026/01/05", a, "1", "1", "0", "0", "0"], ["USD", "IO", "2026/01/12", a, "1", "1", "0", "0", "0"], ["USD", "IO", "2026/01/19", a, "1", "1", "0", "0", "0"]]);
    expect(w).toMatchObject({ period: "weekly" });
  });
});

describe("Meta Ads Manager exports", () => {
  const head = ["Campaign name", "Ad set name", "Ad name", "Ads", "Month", "Delivery status", "Amount spent (USD)", "Impressions", "Link clicks", "Ad ID", "Core Free Signup", "Registrations completed", "Paid Signup - Updated", "Purchases", "Leads", "Landing page views", "MQL", "Reporting starts", "Reporting ends"];
  const row = (name: string, id: string, start: string, spend: string, imp: string, clicks: string, free: string, paid: string) => ["C", "AS", name, name, "m", "active", spend, imp, clicks, id, free, "10", paid, "0", "6", "49778", "", start, start];

  it("is read as Meta, not LinkedIn, with monthly rows, link clicks and typed conversions", () => {
    const r = build([head, row("FB_In-Feed_101BFFTrusted092026_Design_Static__Oct_", "11", "2026-10-01", "100.5", "5000", "40", "29", "2"), row("FB_In-Feed_101BFFTrusted092026_Design_Static__Oct_", "11", "2026-11-01", "50", "2000", "10", "5", "1")]);
    expect(r.error).toBeUndefined();
    expect(r.platform).toBe("meta");
    expect(r.kind).toBe("performance");
    expect(r.period).toBe("monthly");
    expect(r.rows).toHaveLength(2);
    expect(r.rows[0]).toMatchObject({ day: "2026-10-01", spend: 100.5, impressions: 5000, clicks: 40, externalId: "11" });
    expect(r.rows[0].conv).toMatchObject({ free_signup: 29, paid_signup: 2, registrations_completed: 10 });
    expect(r.rows[0].conversions).toBe(31);
    expect(r.ads[0]).toMatchObject({ campaign: "C", adSet: "AS", status: "Active" });
  });
});

describe("Reddit Ads exports", () => {
  const head = ["Campaign Name", "Ad Group Name", "Ad Name", "Date", "Goal", "Impressions", "eCPM", "Clicks", "Amount Spent (USD)", "Total Purchase Conversions", "Total Lead Conversions", "Total Sign Up Conversions", "Watches at 100%"];
  it("is read as Reddit with daily rows, spend, sign-ups and purchases; undated plan rows are ignored", () => {
    const a = "RD_Video_DecisionTime082025, 15s_Design_Video_4:3_Aug_";
    const r = build([head, ["C", "G", a, "2026-01-01", "-", "6839", "5.1", "21", "35.4", "1", "2", "7", "35"], ["C", "G", a, "2026-01-01", "-", "100", "5.1", "1", "1", "0", "0", "1", "0"], ["C", "G", "Static_Draft", "", "CLICKS", "", "", "", "", "", "", "", ""]]);
    expect(r.error).toBeUndefined();
    expect(r).toMatchObject({ platform: "reddit", kind: "performance", period: "daily" });
    expect(r.rows).toHaveLength(1);
    expect(r.rows[0]).toMatchObject({ day: "2026-01-01", impressions: 6939, clicks: 22, videoCompletions: 35, conv: { free_signup: 8, paid_signup: 1, leads: 2 } });
    expect(r.rows[0].conversions).toBe(9);
  });
});
