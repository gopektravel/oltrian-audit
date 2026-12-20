import { describe, expect, it } from "vitest";
import { reviewClaim, reviewSignalsFromPages } from "../src/research/reviews";
import type { CrawledPage } from "../src/research/collectors/crawler";

function page(url: string, over: Partial<CrawledPage["extracted"]> = {}): CrawledPage {
  return {
    url,
    status: 200,
    loadMs: 200,
    bytes: 1000,
    rendered: false,
    extracted: {
      url,
      status: 200,
      h1: [],
      headings: [],
      wordCount: 300,
      openGraph: {},
      twitterCard: {},
      jsonLd: { types: [], errors: [], raw: [] },
      images: { total: 0, missingAlt: 0, srcs: [] },
      links: { internal: [], external: [], mailto: [], tel: [] },
      forms: { count: 0, hasContactForm: false, hasBooking: false, hasNewsletter: false, actions: [] },
      scripts: [],
      stylesheets: [],
      technologies: [],
      analytics: [],
      tracking: [],
      socialLinks: [],
      contactPoints: [],
      textContent: "",
      ...over,
    },
  };
}

describe("review signals", () => {
  it("reads declared ratings and labels them self-reported", () => {
    const p = page("https://acme.example/", {
      jsonLd: { types: ["LocalBusiness"], errors: [], raw: [{ "@type": "LocalBusiness", aggregateRating: { ratingValue: "4.8", reviewCount: 127 } }] },
    });
    const signals = reviewSignalsFromPages([p]);
    expect(signals).toHaveLength(1);
    expect(signals[0]).toMatchObject({ platform: "LocalBusiness", rating: 4.8, count: 127, selfReported: true });
    expect(reviewClaim(signals)).toContain("self-reported on its own site");
  });

  it("finds @graph ratings and named review widgets without inventing values", () => {
    const p = page("https://acme.example/", {
      jsonLd: { types: [], errors: [], raw: [{ "@graph": [{ "@type": "Organization", aggregateRating: { ratingValue: 4.5, ratingCount: 40 } }] }] },
      scripts: ["https://cdn.trustindex.io/loader.js"],
    });
    const signals = reviewSignalsFromPages([p]);
    expect(signals.find((s) => s.rating === 4.5)?.count).toBe(40);
    const widget = signals.find((s) => s.source === "Trustindex widget");
    expect(widget).toMatchObject({ selfReported: false });
    expect(widget?.rating).toBeUndefined();
  });

  it("returns nothing when a page declares nothing", () => {
    expect(reviewSignalsFromPages([page("https://acme.example/")])).toEqual([]);
    expect(reviewClaim([])).toBeUndefined();
  });

  it("deduplicates the same signal repeated on several pages", () => {
    const raw = [{ "@type": "LocalBusiness", aggregateRating: { ratingValue: 5, reviewCount: 10 } }];
    const signals = reviewSignalsFromPages([
      page("https://acme.example/", { jsonLd: { types: [], errors: [], raw } }),
      page("https://acme.example/contact", { jsonLd: { types: [], errors: [], raw } }),
    ]);
    expect(signals).toHaveLength(1);
  });
});
