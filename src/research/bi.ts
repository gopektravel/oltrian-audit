/**
 * Aggregates raw research output into the central BusinessIntelligence record.
 * Deterministic: every field is derived from observations, never invented.
 */

import type { CrawlResult } from "./collectors/crawler";
import { summarizeAiVisibility } from "./collectors/crawler";
import type {
  BusinessIntelligence,
  Confidence,
  ContactPoint,
  WebsiteFindings,
  WebsitePageSummary,
  SocialPresence,
} from "../domain/types";

function src<T>(value: T, confidence: Confidence, source?: string): { value: T; confidence: Confidence; source?: string } {
  return { value, confidence, source };
}

const SOCIAL_PLATFORMS = ["facebook", "instagram", "linkedin", "tiktok", "youtube", "x.com", "twitter", "pinterest"];

export function buildBusinessIntelligence(crawl: CrawlResult, businessName?: string): BusinessIntelligence {
  const home = crawl.pages.find((p) => p.status > 0) ?? crawl.pages[0];
  const ex = home?.extracted;

  const identity: BusinessIntelligence["identity"] = {
    name: src(businessName ?? ex?.openGraph["site_name"] ?? ex?.title?.split(/[|\-–]/)[0].trim() ?? new URL(crawl.finalUrl).hostname, businessName ? "stated" : "inferred", crawl.finalUrl),
    description: ex?.description ? src(ex.description, "verified", crawl.finalUrl) : undefined,
    languages: ex?.lang ? src([ex.lang.split("-")[0]], "verified", crawl.finalUrl) : undefined,
    locations: [],
  };

  const website: WebsiteFindings = {
    url: crawl.startUrl,
    reachable: crawl.reachable,
    finalUrl: crawl.finalUrl,
    title: ex?.title,
    description: ex?.description,
    pagesCrawled: crawl.pages.length,
    pages: crawl.pages.map<WebsitePageSummary>((p) => ({
      url: p.url,
      status: p.status,
      title: p.extracted.title,
      description: p.extracted.description,
      h1: p.extracted.h1,
      wordCount: p.extracted.wordCount,
      loadMs: p.loadMs,
      bytes: p.bytes,
      depth: p.url === crawl.finalUrl ? 0 : 1,
      error: p.error,
    })),
    sitemap: { found: crawl.sitemap.found, url: crawl.sitemap.url, urlCount: crawl.sitemap.urlCount },
    robots: crawl.robots.found
      ? { found: true, raw: crawl.robots.raw, sitemapDirectives: crawl.robots.sitemapDirectives, disallows: crawl.robots.disallows, aiCrawlerRules: crawl.robots.aiCrawlerRules }
      : { found: false, sitemapDirectives: [], disallows: [], aiCrawlerRules: {} },
    aiVisibility: summarizeAiVisibility(crawl.robots.raw, crawl.llmsTxt?.found ?? false),
    https: crawl.finalUrl.startsWith("https://"),
    metadata: ex
      ? {
          titleLength: ex.title?.length,
          descriptionLength: ex.description?.length,
          hasCanonical: Boolean(ex.canonical),
          hasOpenGraph: Object.keys(ex.openGraph).length > 0,
          hasTwitterCard: Object.keys(ex.twitterCard).length > 0,
          hasFavicon: Boolean(ex.favicon),
          hasViewport: Boolean(ex.viewport),
        }
      : undefined,
    structuredData: ex ? { types: ex.jsonLd.types, errors: ex.jsonLd.errors } : undefined,
    headings: ex
      ? {
          h1Count: ex.h1.length,
          skippedLevels: ex.headings.reduce((acc, h, i, arr) => (i > 0 && h.level - arr[i - 1].level > 1 ? acc + 1 : acc), 0),
        }
      : undefined,
    images: ex ? { total: ex.images.total, missingAlt: ex.images.missingAlt, oversized: 0 } : undefined,
    links: ex
      ? {
          internal: new Set(crawl.pages.flatMap((p) => p.extracted.links.internal)).size,
          external: new Set(crawl.pages.flatMap((p) => p.extracted.links.external)).size,
          broken: crawl.pages.filter((p) => p.status >= 400).length,
        }
      : undefined,
    forms: ex ? { count: ex.forms.count, hasContactForm: ex.forms.hasContactForm, hasBooking: ex.forms.hasBooking, hasNewsletter: ex.forms.hasNewsletter } : undefined,
    technologies: dedupeTech(crawl).map((t) => ({ name: t.name, category: t.category, confidence: t.confidence })),
    analytics: [...new Set(crawl.pages.flatMap((p) => p.extracted.analytics))],
    tracking: [...new Set(crawl.pages.flatMap((p) => p.extracted.tracking))],
    socialLinks: [...new Set(crawl.pages.flatMap((p) => p.extracted.socialLinks))],
    contactPoints: collectContacts(crawl),
    textContent: crawl.pages
      .slice(0, 3)
      .map((p) => `## ${p.url}\n${p.extracted.textContent.slice(0, 6000)}`)
      .join("\n\n")
      .slice(0, 18000),
    design: { viewportScreenshots: crawl.pages.filter((p) => p.screenshotPath).length, notes: [] },
  };

  const social: SocialPresence[] = SOCIAL_PLATFORMS.map((platform) => {
    const url = (website.socialLinks ?? []).find((s) => s.toLowerCase().includes(platform));
    return { platform, url, found: Boolean(url) };
  }).filter((s) => s.found);

  return {
    identity,
    website,
    social,
    coverage: {
      modules: {
        website: crawl.reachable ? "done" : "failed",
        maps: "skipped",
        searchVisibility: "skipped",
        competitors: "skipped",
      },
      score: crawl.reachable ? 0.25 : 0,
    },
    unknowns: ["No owner-provided financials yet."],
  };
}

function dedupeTech(crawl: CrawlResult) {
  const seen = new Map<string, { name: string; category: string; confidence: "verified" | "inferred" }>();
  for (const p of crawl.pages) for (const t of p.extracted.technologies) if (!seen.has(t.name)) seen.set(t.name, t);
  return [...seen.values()];
}

function collectContacts(crawl: CrawlResult): ContactPoint[] {
  const out = new Map<string, ContactPoint>();
  for (const p of crawl.pages) {
    for (const c of p.extracted.contactPoints) {
      const key = `${c.kind}:${c.value}`;
      if (!out.has(key)) out.set(key, { kind: c.kind as ContactPoint["kind"], value: c.value, confidence: "verified", source: p.url });
    }
  }
  return [...out.values()];
}
