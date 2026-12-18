import { describe, expect, it } from "vitest";
import { analyzeMessaging, messagingEvidenceFrom } from "../src/research/messaging";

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
