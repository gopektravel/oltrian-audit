import { describe, expect, it } from "vitest";
import { rateSource, reliabilityLabel } from "../src/research/reliability";

describe("source reliability", () => {
  it("rates third-party data above the business's own pages", () => {
    const third = rateSource("places");
    const own = rateSource("crawler");
    expect(third.score).toBeGreaterThan(own.score);
    expect(own.level).toBe("measured");
  });

  it("rates registry data high and review widgets low", () => {
    expect(rateSource("domain").level).toBe("registry");
    expect(rateSource("reviews", "Review signals: Trustindex widget").level).toBe("widget");
  });

  it("never upgrades a self-published claim to independent", () => {
    const r = rateSource("page", "Review signals: LocalBusiness 4.8 self-reported on its own site");
    expect(r.level).not.toBe("independent");
    expect(r.score).toBeLessThan(rateSource("competitors").score);
  });

  it("produces a readable label", () => {
    expect(reliabilityLabel(rateSource("axe"))).toMatch(/^measured \(0\.8\): /);
  });
});
