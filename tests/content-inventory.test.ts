import { describe, expect, it } from "vitest";
import { contentInventory, inventoryClaim, pageKind } from "../src/research/content-inventory";
import type { CrawledPage } from "../src/research/collectors/crawler";

function page(url: string, title: string, over: Partial<CrawledPage["extracted"]> = {}): CrawledPage {
  return {
    url,
    status: 200,
    loadMs: 300,
    bytes: 1000,
    rendered: false,
    extracted: {
      url,
      status: 200,
      title,
      h1: [],
      headings: [],
      wordCount: 500,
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

describe("content inventory", () => {
  const pages = [
    page("https://acme.example/", "Acme Plumbing Melbourne"),
    page("https://acme.example/services/blocked-drains", "Blocked drains"),
    page("https://acme.example/services/hot-water", "Hot water repairs"),
    page("https://acme.example/pricing", "Our pricing"),
    page("https://acme.example/contact", "Contact us"),
    page("https://acme.example/blog/tips", "Winter plumbing tips"),
  ];

  it("classifies pages from measured signals", () => {
    expect(pageKind(pages[1]!)).toBe("service");
    expect(pageKind(pages[3]!)).toBe("pricing");
    expect(pageKind(pages[4]!)).toBe("contact");
    expect(pageKind(pages[5]!)).toBe("blog");
    expect(pageKind(page("https://acme.example/book", "Book", { forms: { count: 1, hasContactForm: false, hasBooking: true, hasNewsletter: false, actions: [] } }))).toBe("booking");
    // A booking widget does not turn a service page into a booking page.
    expect(pageKind(page("https://acme.example/services/hot-water", "Hot water repairs", { forms: { count: 1, hasContactForm: false, hasBooking: true, hasNewsletter: false, actions: [] } }))).toBe("service");
  });

  it("builds a deduplicated inventory with distinct services", () => {
    const inv = contentInventory([...pages, page("https://acme.example/services/hot-water-2", "Hot water repairs")]);
    // The extra page is also a service page (4), but its title is deduplicated.
    expect(inv.counts.service).toBe(4);
    // The homepage is a service page too: its title names the trade ("Plumbing").
    expect(inv.services).toEqual(["Acme Plumbing Melbourne", "Blocked drains", "Hot water repairs"]);
    expect(inv.hasPricing).toBe(true);
    expect(inv.hasBlog).toBe(true);
    expect(inv.words).toBe(7 * 500);
  });

  it("summarises without inventing anything", () => {
    const claim = inventoryClaim(contentInventory([page("https://acme.example/", "Acme")]));
    expect(claim).toMatch(/^Content inventory: /);
    expect(claim).toContain("500 words total");
    expect(claim).not.toContain("service pages");
  });
});
