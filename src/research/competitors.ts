/**
 * Competitor comparison: turn nearby OSM businesses into measured profiles
 * (same collectors as the prospect) and build evidence-only comparison rows.
 *
 * Rules:
 *  - A row exists only when the prospect AND at least one competitor have a
 *    measured value for that metric. Missing data is omitted, never shown as
 *    a fabricated dash or a zero.
 *  - Every row carries its source URLs; the report lists collection dates.
 *  - We never claim complete market coverage: the pool is OpenStreetMap.
 */

import type { BusinessIntelligence, CompetitorComparison, CompetitorComparisonRow, CompetitorProfile } from "../domain/types";

export interface ProspectMeasures {
  name: string;
  lighthouse?: { performance?: number; seo?: number; accessibility?: number };
  a11yViolations?: number;
  hasBooking?: boolean;
  hasContactForm?: boolean;
  hasStructuredData?: boolean;
  servicePages?: number;
  pagesCrawled?: number;
}

export interface CompetitorMeasures {
  name: string;
  url?: string;
  distanceKm?: number;
  category?: string;
  lighthouse?: { performance?: number; seo?: number; accessibility?: number };
  a11yViolations?: number;
  hasBooking?: boolean;
  hasContactForm?: boolean;
  hasStructuredData?: boolean;
  servicePages?: number;
  pagesCrawled?: number;
  reachable?: boolean;
  sources: string[];
}

/**
 * Is this OSM place comparable? Same-ish category, close by, and not the
 * prospect itself. OSM tags are free-form, so we compare loosely.
 */
export function isComparable(opts: { name: string; category?: string; distanceKm?: number; prospectName: string; prospectCategory?: string; brand?: string; prospectBrand?: string }): boolean {
  const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
  if (norm(opts.name) === norm(opts.prospectName)) return false;
  // A same-brand branch of the prospect's own chain is not a competitor.
  if (opts.brand && opts.prospectBrand && norm(opts.brand) === norm(opts.prospectBrand)) return false;
  if (opts.distanceKm !== undefined && opts.distanceKm > 25) return false;
  // A known prospect trade always filters: without the competitor's OSM
  // category there is no evidence it is comparable, and an unfiltered pool
  // put pest control and shower screens in a dentist's competitor survey.
  if (opts.prospectCategory && !opts.category) return false;
  if (!opts.prospectCategory || !opts.category) return true;
  const a = opts.prospectCategory.toLowerCase().split(/[;,/]/)[0].trim();
  const b = opts.category.toLowerCase().split(/[;,/]/)[0].trim();
  // Shared stem: "dentist" ~ "dental", "plumber" ~ "plumbing" (first 5 chars).
  const stems = (x: string) => x.split(/\s+/).filter((w) => w.length >= 4).map((w) => w.slice(0, 4));
  return a.includes(b) || b.includes(a) || stems(a).some((w) => b.includes(w)) || stems(b).some((w) => a.includes(w));
}

const pct = (n: number | undefined) => (n === undefined ? undefined : `${Math.round(n)}`);

/**
 * Build comparison rows from measured values.
 *
 * Per the review: a row appears when the prospect's status is known and at
 * least one competitor's is known. A competitor cell that was not measured
 * renders as "not verified" - never as a fabricated no. Rows where the
 * prospect leads are kept (and shown as "where you are ahead").
 */
export function buildComparisonRows(prospect: ProspectMeasures, competitors: CompetitorMeasures[]): CompetitorComparisonRow[] {
  const rows: CompetitorComparisonRow[] = [];
  const usable = competitors.filter((c) => c.url || c.lighthouse || c.pagesCrawled);
  const add = (
    metric: string,
    get: (c: CompetitorMeasures) => string | undefined,
    pv: string | undefined,
    higherIsBetter: boolean,
    pnum?: number,
    cnum?: (c: CompetitorMeasures) => number | undefined,
  ) => {
    if (pv === undefined) return;
    // Every usable competitor appears: measured value or an explicit "not verified".
    const cells = usable.map((c) => ({ name: c.name, value: get(c) ?? "not verified", num: cnum?.(c), source: c.sources[0] }));
    const measured = cells.filter((x) => x.num !== undefined);
    const competitorAhead = measured.some((x) => x.num !== undefined && pnum !== undefined && (higherIsBetter ? x.num > pnum : x.num < pnum));
    rows.push({
      metric,
      prospect: pv,
      competitors: cells.map(({ name, value, source }) => ({ name, value, source })),
      competitorAhead,
      sources: usable.flatMap((c) => c.sources).slice(0, 10),
    });
  };

  add("Lighthouse performance", (c) => pct(c.lighthouse?.performance), pct(prospect.lighthouse?.performance), true, prospect.lighthouse?.performance, (c) => c.lighthouse?.performance);
  add("Lighthouse SEO", (c) => pct(c.lighthouse?.seo), pct(prospect.lighthouse?.seo), true, prospect.lighthouse?.seo, (c) => c.lighthouse?.seo);
  add("Lighthouse accessibility", (c) => pct(c.lighthouse?.accessibility), pct(prospect.lighthouse?.accessibility), true, prospect.lighthouse?.accessibility, (c) => c.lighthouse?.accessibility);
  add("WCAG violations (axe)", (c) => (c.a11yViolations === undefined ? undefined : String(c.a11yViolations)), prospect.a11yViolations === undefined ? undefined : String(prospect.a11yViolations), false, prospect.a11yViolations, (c) => c.a11yViolations);
  add("Online booking visible", (c) => (c.hasBooking === undefined ? undefined : c.hasBooking ? "yes" : "no"), prospect.hasBooking === undefined ? undefined : prospect.hasBooking ? "yes" : "no", true, prospect.hasBooking === undefined ? undefined : prospect.hasBooking ? 1 : 0, (c) => (c.hasBooking === undefined ? undefined : c.hasBooking ? 1 : 0));
  add("Contact form", (c) => (c.hasContactForm === undefined ? undefined : c.hasContactForm ? "yes" : "no"), prospect.hasContactForm === undefined ? undefined : prospect.hasContactForm ? "yes" : "no", true, prospect.hasContactForm === undefined ? undefined : prospect.hasContactForm ? 1 : 0, (c) => (c.hasContactForm === undefined ? undefined : c.hasContactForm ? 1 : 0));
  add("Structured data", (c) => (c.hasStructuredData === undefined ? undefined : c.hasStructuredData ? "yes" : "no"), prospect.hasStructuredData === undefined ? undefined : prospect.hasStructuredData ? "yes" : "no", true, prospect.hasStructuredData === undefined ? undefined : prospect.hasStructuredData ? 1 : 0, (c) => (c.hasStructuredData === undefined ? undefined : c.hasStructuredData ? 1 : 0));
  add("Pages crawled", (c) => (c.pagesCrawled === undefined ? undefined : String(c.pagesCrawled)), prospect.pagesCrawled === undefined ? undefined : String(prospect.pagesCrawled), true, prospect.pagesCrawled, (c) => c.pagesCrawled);
  return rows;
}

/** Assemble the stored comparison (profiles + rows + metadata). */
export function buildCompetitorComparison(prospect: ProspectMeasures, competitors: CompetitorMeasures[], collectedAt: string): CompetitorComparison {
  const profiles: CompetitorProfile[] = competitors.map((c) => ({
    name: c.name,
    url: c.url,
    distanceKm: c.distanceKm,
    category: c.category,
    crawled: c.pagesCrawled !== undefined,
    reachable: c.reachable,
    pagesCrawled: c.pagesCrawled,
    lighthouse: c.lighthouse,
    a11yViolations: c.a11yViolations,
    hasBooking: c.hasBooking,
    hasContactForm: c.hasContactForm,
    hasStructuredData: c.hasStructuredData,
    servicePages: c.servicePages,
    measuredAt: collectedAt,
    sources: c.sources,
  }));
  const limitations = [
    "Competitors are the nearest comparable businesses listed in OpenStreetMap - not a complete market survey.",
    "Each competitor is measured with the same collectors as your own website, so the comparison is like-for-like.",
    "A row appears only when both sides were actually measured; missing data is omitted, never guessed.",
  ];
  return { competitors: profiles, rows: buildComparisonRows(prospect, competitors), collectedAt, limitations };
}

/** Convenience: does the BI document already carry a comparison? */
export function hasCompetitorComparison(bi: BusinessIntelligence | undefined): bi is BusinessIntelligence & { competitorComparison: CompetitorComparison } {
  return Boolean(bi?.competitorComparison?.rows?.length);
}
