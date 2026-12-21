import { describe, expect, it } from "vitest";
import { buildComparisonRows, buildCompetitorComparison, isComparable } from "../src/research/competitors";

const comp = (over: Partial<Parameters<typeof buildComparisonRows>[1][number]>) => ({
  name: "Comp A",
  url: "https://comp-a.example",
  sources: ["https://comp-a.example"],
  ...over,
});

describe("competitor comparability", () => {
  it("rejects the prospect itself and far-away businesses", () => {
    expect(isComparable({ name: "Bakkerij Van Damme", prospectName: "Bakkerij Van Damme" })).toBe(false);
    expect(isComparable({ name: "Other Bakery", distanceKm: 40, prospectName: "Bakkerij Van Damme" })).toBe(false);
    expect(isComparable({ name: "Other Bakery", distanceKm: 3, prospectName: "Bakkerij Van Damme" })).toBe(true);
  });
  it("matches loose OSM categories", () => {
    expect(isComparable({ name: "X", category: "dentist", prospectName: "Y", prospectCategory: "Dental clinic" })).toBe(true);
    expect(isComparable({ name: "X", category: "car_repair", prospectName: "Y", prospectCategory: "Dental clinic" })).toBe(false);
  });
  it("rejects a competitor with no category when the prospect's trade is known", () => {
    // Regression: a dentist's survey once included shower screens and pest
    // control because an uncategorised OSM entry was accepted unconditionally.
    expect(isComparable({ name: "X", prospectName: "Y", prospectCategory: "Dental clinic" })).toBe(false);
    // Unknown prospect trade stays inclusive (nothing to filter on).
    expect(isComparable({ name: "X", prospectName: "Y" })).toBe(true);
  });
});

describe("comparison rows", () => {
  it("only builds rows both sides actually measured", () => {
    const rows = buildComparisonRows({ name: "Me", lighthouse: { performance: 80 } }, [comp({ lighthouse: { performance: 60 } })]);
    expect(rows.map((r) => r.metric)).toEqual(["Lighthouse performance"]);
    // only the prospect measured SEO: no row
    expect(rows.find((r) => r.metric === "Lighthouse SEO")).toBeUndefined();
  });
  it("marks competitor ahead only when the number is worse for the prospect", () => {
    const ahead = buildComparisonRows({ name: "Me", lighthouse: { performance: 40 } }, [comp({ lighthouse: { performance: 90 } })]);
    expect(ahead[0].competitorAhead).toBe(true);
    const behind = buildComparisonRows({ name: "Me", lighthouse: { performance: 95 } }, [comp({ lighthouse: { performance: 40 } })]);
    expect(behind[0].competitorAhead).toBe(false);
  });
  it("shows not verified instead of hiding an unmeasured competitor", () => {
    const rows = buildComparisonRows({ name: "Me", a11yViolations: 4 }, [comp({}), comp({ name: "Comp B", a11yViolations: 1 })]);
    expect(rows[0].competitors).toEqual([
      { name: "Comp A", value: "not verified", source: "https://comp-a.example" },
      { name: "Comp B", value: "1", source: "https://comp-a.example" },
    ]);
    expect(rows[0].competitorAhead).toBe(true);
  });
  it("keeps rows where the prospect leads and treats fewer violations as better", () => {
    const rows = buildComparisonRows({ name: "Me", a11yViolations: 1 }, [comp({ a11yViolations: 9 })]);
    expect(rows[0].competitorAhead).toBe(false);
  });
  it("carries honest limitations and collection date", () => {
    const c = buildCompetitorComparison({ name: "Me", lighthouse: { performance: 70 } }, [comp({ lighthouse: { performance: 50 } })], "2026-12-18T00:00:00Z");
    expect(c.collectedAt).toBe("2026-12-18T00:00:00Z");
    expect(c.limitations.join(" ")).toMatch(/OpenStreetMap/);
    expect(c.rows[0].sources).toContain("https://comp-a.example");
  });
});

describe("same-brand branches are not competitors", () => {
  it("excludes a branch of the prospect's own chain", () => {
    expect(isComparable({ name: "Van Damme Bruges", brand: "Van Damme", prospectName: "Bakkerij Van Damme", prospectBrand: "Van Damme" })).toBe(false);
    expect(isComparable({ name: "Other Bakery", brand: "Other", prospectName: "Bakkerij Van Damme", prospectBrand: "Van Damme" })).toBe(true);
  });
});
