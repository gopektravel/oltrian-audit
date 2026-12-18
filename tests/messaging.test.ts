import { describe, expect, it } from "vitest";
import { analyzeMessaging, messagingEvidenceFrom } from "../src/research/messaging";
import { computeDiscoveryImpact, computeWorkflowImpact, DISCOVERY_CATALOGUE } from "../src/research/discovery";

const ev = (over: Partial<Parameters<typeof analyzeMessaging>[0]>) => ({
  h1: [],
  headings: [],
  primaryCtas: [],
  sampleText: "",
  ...over,
});

describe("messaging analysis", () => {
  it("scores a clear, customer-first hero higher than a company-centric one", () => {
    const good = analyzeMessaging(ev({
      heroHeadline: "Get your plumbing problem fixed without chasing contractors",
      description: "For homeowners in Ghent. Fast repairs with a 2-year guarantee.",
      h1: ["Get your plumbing problem fixed without chasing contractors"],
      primaryCtas: ["Request a quote"],
      sampleText: "We repair leaks, install boilers. 15 years experience, 4.9 stars from 300 reviews.",
    }));
    const bad = analyzeMessaging(ev({
      heroHeadline: "We are a plumbing company since 1998",
      description: "Quality solutions.",
      h1: ["We are a plumbing company since 1998"],
      primaryCtas: ["Contact us"],
      sampleText: "We provide innovative solutions.",
    }));
    expect(good.score).toBeGreaterThan(bad.score);
    expect(good.customerFirst).toBe(true);
    expect(bad.customerFirst).toBe(false);
    expect(good.checks.find((c) => c.key === "outcome")!.score).toBe(1);
  });
  it("flags generic CTAs and jargon", () => {
    const r = analyzeMessaging(ev({ h1: ["Welcome"], primaryCtas: ["Contact us", "Read more"], sampleText: "Innovative solutions with passion." }));
    expect(r.weakCtas.length).toBeGreaterThan(0);
    expect(r.jargon).toEqual(expect.arrayContaining(["solutions", "innovative", "passion"]));
    expect(r.checks.find((c) => c.key === "cta")!.score).toBeCloseTo(0.33, 2);
  });
  it("understands Dutch copy", () => {
    const r = analyzeMessaging(ev({
      heroHeadline: "Uw lekkage snel opgelost zonder gedoe",
      description: "Voor huiseigenaren in Gent. Gratis offerte.",
      h1: ["Uw lekkage snel opgelost zonder gedoe"],
      primaryCtas: ["Vraag een offerte"],
      sampleText: "Wij lossen problemen op. 20 jaar ervaring, garantie op het werk.",
    }));
    expect(r.checks.find((c) => c.key === "problem")!.score).toBe(1);
    expect(r.checks.find((c) => c.key === "trust")!.score).toBe(1);
    expect(r.strongCtas).toContain("Vraag een offerte");
  });
  it("builds evidence from a page without inventing data", () => {
    const e = messagingEvidenceFrom({ title: "T", h1: ["H"], headings: Array.from({ length: 30 }, (_, i) => `h${i}`), ctas: ["Book now", "x"], text: "one two three" });
    expect(e.heroHeadline).toBe("H");
    expect(e.headings).toHaveLength(20);
    expect(e.primaryCtas).toEqual(["Book now", "x"]);
    expect(e.sampleText).toBe("one two three");
  });
});

describe("operational discovery calculator", () => {
  it("computes hours, recoverable time and capacity value transparently", () => {
    const w = { id: "invoicing", label: "Invoicing", executionsPerMonth: 100, minutesPerExecution: 6, employees: 1, feasibility: 0.8, savingsShare: 0.75, hourlyCost: 40 };
    const i = computeWorkflowImpact(w);
    expect(i.hoursMonthly).toBe(10);
    expect(i.automatableHours).toBe(8);
    expect(i.recoverableHours).toBe(6);
    expect(i.recoveredValueMonthly).toBe(240); // 6h * 40
    expect(i.daysPerYear).toBe(9); // 6h*12/8
  });
  it("sums multiple workflows without scaling a stored total", () => {
    const base = { label: "x", employees: 1, feasibility: 1, savingsShare: 1, hourlyCost: 60 };
    const impact = computeDiscoveryImpact([
      { ...base, id: "a", executionsPerMonth: 10, minutesPerExecution: 30 },
      { ...base, id: "b", executionsPerMonth: 20, minutesPerExecution: 15 },
    ]);
    expect(impact.totals.hoursMonthly).toBe(10); // 5 + 5
    expect(impact.totals.recoveredValueMonthly).toBe(600);
    expect(impact.totals.recoverableDaysPerYear).toBe(15);
  });
  it("treats unknown feasibility as zero, never as optimistic", () => {
    const i = computeWorkflowImpact({ id: "z", label: "z", executionsPerMonth: 10, minutesPerExecution: 10, employees: 1, feasibility: Number.NaN, savingsShare: 1, hourlyCost: 40 });
    expect(i.recoverableHours).toBe(0);
  });
});

describe("discovery catalogue", () => {
  it("gives every specialist its own workflows and keeps ids unique within one", () => {
    for (const sp of ["ollie", "web", "spark", "scout", "echo"] as const) {
      const list = DISCOVERY_CATALOGUE[sp];
      expect(list.length).toBeGreaterThan(0);
      expect(new Set(list.map((w) => w.id)).size).toBe(list.length);
    }
    expect(DISCOVERY_CATALOGUE.ollie.map((w) => w.id)).toContain("invoicing");
    expect(DISCOVERY_CATALOGUE.echo.map((w) => w.id)).toContain("phone handling");
  });
});
