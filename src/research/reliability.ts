/**
 * Per-source reliability: how much weight an observation deserves, from
 * what kind of source it came from - not from how many times it was seen.
 *
 * The scale is explicit and testable so a report can state why one claim is
 * trusted more than another. It never upgrades a self-published claim into
 * an independent one: the business saying something about itself is
 * `self-reported`, however many of its own pages repeat it.
 */

export type ReliabilityLevel = "independent" | "registry" | "measured" | "self-reported" | "widget";

export interface Reliability {
  level: ReliabilityLevel;
  score: number;
  reason: string;
}

const SCORES: Record<ReliabilityLevel, number> = {
  independent: 1,
  registry: 0.9,
  measured: 0.8,
  "self-reported": 0.5,
  widget: 0.4,
};

/** Rate one evidence source by its collector and the claim's own wording. */
export function rateSource(collector: string, claim = ""): Reliability {
  if (/competitors|places|openstreetmap|nominatim/i.test(collector)) {
    return { level: "independent", score: SCORES.independent, reason: "third-party data about the business, not published by it" };
  }
  if (/domain|rdap|dns|whois/i.test(collector)) {
    return { level: "registry", score: SCORES.registry, reason: "domain registry / DNS records" };
  }
  if (/axe|lighthouse|performance|crawler|page|consistency|content-inventory|structured-data|journeys/i.test(collector)) {
    return { level: "measured", score: SCORES.measured, reason: "measured directly from the site or a test tool" };
  }
  if (/review/i.test(collector) || /self-reported|widget/i.test(claim)) {
    return { level: "widget", score: SCORES.widget, reason: "review widget or rating published by the business itself" };
  }
  return { level: "self-reported", score: SCORES["self-reported"], reason: "the business's own pages say it" };
}

/** One-line label for a report, e.g. "measured (0.8): ...". */
export function reliabilityLabel(r: Reliability): string {
  return `${r.level} (${r.score}): ${r.reason}`;
}
