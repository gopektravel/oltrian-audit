/**
 * Review signals from the pages already crawled - no paid API.
 *
 * Reads only what the page itself declares: schema.org AggregateRating /
 * Review in JSON-LD, and named third-party review widgets in the HTML.
 * A rating the business publishes about itself is labelled as such; it is
 * never presented as an independently collected review.
 */

import type { CrawledPage } from "./collectors/crawler";

export interface ReviewSignal {
  /** Where it came from: "own site JSON-LD", "Trustindex widget", ... */
  source: string;
  platform: string;
  rating?: number;
  count?: number;
  /** True when the business's own page states it (not an independent listing). */
  selfReported: boolean;
  pageUrl: string;
}

const WIDGETS: [RegExp, string][] = [
  [/trustindex/i, "Trustindex"],
  [/elfsight|elfsight-app/i, "Elfsight"],
  [/birdeye/i, "Birdeye"],
  [/podium/i, "Podium"],
  [/reviews\.io|reviewsio/i, "Reviews.io"],
  [/trustpilot/i, "Trustpilot"],
  [/google-reviews|gmb-api|widget-google-reviews/i, "Google reviews widget"],
  [/facebook.*reviews|fb-reviews/i, "Facebook reviews widget"],
];

interface JsonLdNode {
  "@type"?: string | string[];
  aggregateRating?: { ratingValue?: string | number; reviewCount?: string | number; ratingCount?: string | number };
  ratingValue?: string | number;
  reviewCount?: string | number;
}

function num(v: unknown): number | undefined {
  const n = typeof v === "number" ? v : typeof v === "string" ? Number(v.replace(",", ".")) : NaN;
  return Number.isFinite(n) ? n : undefined;
}

/** Walk arbitrary JSON-LD (objects, arrays, @graph) for rating nodes. */
function ratingNodes(raw: unknown[]): JsonLdNode[] {
  const out: JsonLdNode[] = [];
  const visit = (v: unknown) => {
    if (Array.isArray(v)) return v.forEach(visit);
    if (!v || typeof v !== "object") return;
    const o = v as Record<string, unknown>;
    if (o.aggregateRating || o.ratingValue) out.push(o as JsonLdNode);
    if (o["@graph"]) visit(o["@graph"]);
  };
  raw.forEach(visit);
  return out;
}

/** Collect review signals across every crawled page, deduplicated. */
export function reviewSignalsFromPages(pages: CrawledPage[]): ReviewSignal[] {
  const out: ReviewSignal[] = [];
  const seen = new Set<string>();
  const push = (s: ReviewSignal) => {
    const key = `${s.source}|${s.platform}|${s.rating}|${s.count}`;
    if (seen.has(key)) return;
    seen.add(key);
    out.push(s);
  };
  for (const page of pages) {
    const x = page.extracted;
    if (!x) continue;
    for (const node of ratingNodes(x.jsonLd.raw)) {
      const agg = node.aggregateRating;
      const rating = num(agg?.ratingValue ?? node.ratingValue);
      const count = num(agg?.reviewCount ?? agg?.ratingCount ?? node.reviewCount);
      if (rating === undefined && count === undefined) continue;
      const type = Array.isArray(node["@type"]) ? node["@type"].join(",") : node["@type"];
      push({
        source: "own site JSON-LD",
        platform: type ?? "unknown",
        rating,
        count,
        selfReported: true,
        pageUrl: page.url,
      });
    }
    const html = [x.scripts.join(" "), x.textContent.slice(0, 4000)].join(" ");
    for (const [re, platform] of WIDGETS) {
      if (re.test(html)) push({ source: `${platform} widget`, platform, selfReported: false, pageUrl: page.url });
    }
  }
  return out;
}

/** One-line, honest summary for evidence and the dossier. */
export function reviewClaim(signals: ReviewSignal[]): string | undefined {
  if (!signals.length) return undefined;
  const rated = signals.filter((s) => s.rating !== undefined).map((s) => `${s.platform} ${s.rating}${s.count !== undefined ? ` from ${s.count}` : ""} (${s.selfReported ? "self-reported on its own site" : s.source})`);
  const widgets = signals.filter((s) => s.rating === undefined).map((s) => s.platform);
  const parts = [...rated, ...(widgets.length ? [`widgets: ${[...new Set(widgets)].join(", ")}`] : [])];
  return `Review signals: ${parts.join("; ")}`;
}
