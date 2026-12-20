import { describe, expect, it } from "vitest";
import { answersToFinancialInputs, generateQuestions } from "../src/research/questions";
import type { BusinessIntelligence } from "../src/domain/types";

const emptyBi: BusinessIntelligence = {
  identity: { name: { value: "X", confidence: "stated" }, locations: [] },
};

describe("question generation", () => {
  it("always includes the core financial questions", () => {
    const qs = generateQuestions(emptyBi);
    const keys = qs.map((q) => q.key);
    for (const k of ["objective", "monthly_revenue", "average_transaction_value", "close_rate", "missed_calls"]) expect(keys).toContain(k);
  });

  it("adapts to a reachable website", () => {
    const bi: BusinessIntelligence = {
      ...emptyBi,
      website: { url: "https://x.be", reachable: true, pagesCrawled: 1, pages: [], forms: { count: 1, hasContactForm: true, hasBooking: false, hasNewsletter: false } },
    };
    const keys = generateQuestions(bi).map((q) => q.key);
    expect(keys).toContain("monthly_visitors");
    expect(keys).not.toContain("has_website");
    expect(keys).not.toContain("contact_form_intent");
  });

  it("asks about website state when unreachable", () => {
    const bi: BusinessIntelligence = { ...emptyBi, website: { url: "https://x.be", reachable: false, pagesCrawled: 0, pages: [] } };
    expect(generateQuestions(bi).map((q) => q.key)).toContain("website_state");
  });

  it("never re-asks answered questions", () => {
    const qs = generateQuestions(emptyBi, { monthly_revenue: 5000 });
    expect(qs.map((q) => q.key)).not.toContain("monthly_revenue");
  });

  it("adds Google profile question when no Maps presence", () => {
    expect(generateQuestions(emptyBi).map((q) => q.key)).toContain("google_profile");
    const withMaps = generateQuestions({ ...emptyBi, maps: { found: true } });
    expect(withMaps.map((q) => q.key)).not.toContain("google_profile");
  });
});

describe("answers to financial inputs", () => {
  it("maps numeric answers", () => {
    const out = answersToFinancialInputs({ monthly_revenue: 10000, missed_calls: "12", average_transaction_value: "€ 250" }, "EUR");
    expect(out.monthlyRevenue).toBe(10000);
    expect(out.missedCallsPerMonth).toBe(12);
    expect(out.averageTransactionValue).toBe(250);
    expect(out.currency).toBe("EUR");
  });

  it("normalizes percentages", () => {
    const out = answersToFinancialInputs({ gross_margin: 40, close_rate: 0.5, current_conversion_rate: "2%" }, "EUR");
    expect(out.grossMargin).toBeCloseTo(0.4);
    expect(out.closeRate).toBe(0.5);
    expect(out.currentConversionRate).toBeCloseTo(0.02);
  });

  it("reads a fraction answer as a fraction, not a mangled number", () => {
    // "4/10" used to strip to "4.10" -> 4.1 -> clamped later to 100%.
    expect(answersToFinancialInputs({ close_rate: "4/10" }, "EUR").closeRate).toBeCloseTo(0.4);
    expect(answersToFinancialInputs({ close_rate: "4 out of 10" }, "EUR").closeRate).toBeCloseTo(0.4);
    expect(answersToFinancialInputs({ close_rate: "7 / 10" }, "EUR").closeRate).toBeCloseTo(0.7);
  });

  it("turns admin hours into an aggregate task", () => {
    const out = answersToFinancialInputs({ admin_hours_weekly: 10, hourly_labor_cost: 40, biggest_manual_task: "Invoicing" }, "EUR");
    const tasks = out.adminTasks as { name: string; frequencyPerMonth: number; hourlyCost: number }[];
    expect(tasks[0].name).toBe("Invoicing");
    expect(tasks[0].frequencyPerMonth).toBe(43);
    expect(tasks[0].hourlyCost).toBe(40);
  });

  it("ignores unparseable values", () => {
    const out = answersToFinancialInputs({ monthly_revenue: "unknown" }, "EUR");
    expect(out.monthlyRevenue).toBeUndefined();
  });
});
