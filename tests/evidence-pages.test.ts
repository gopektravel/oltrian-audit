import { describe, expect, it } from "vitest";
import { pageEvidence, pageEvidenceBatch } from "../src/research/evidence-pages";
import type { CrawledPage } from "../src/research/collectors/crawler";

function page(over: Partial<Omit<CrawledPage, "extracted">> & { extracted?: Partial<CrawledPage["extracted"]> } = {}): CrawledPage {
  const { extracted, ...rest } = over;
  return {
    url: "https://acme.example/",
    status: 200,
    loadMs: 400,
    bytes: 50_000,
    rendered: false,
    extracted: {
      url: "https://acme.example/",
      status: 200,
      h1: ["Plumbing in Melbourne"],
      headings: [],
      wordCount: 800,
      openGraph: {},
      twitterCard: {},
      jsonLd: { types: [], errors: [], raw: [] },
      images: { total: 4, missingAlt: 0, srcs: [] },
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
      viewport: "width=device-width",
      ...extracted,
    } as CrawledPage["extracted"],
    ...rest,
  };
}

describe("per-page evidence", () => {
  it("cites a page with a real conversion or contact signal", () => {
    const e = pageEvidence(page({ url: "https://acme.example/contact", extracted: { forms: { count: 1, hasContactForm: true, hasBooking: false, hasNewsletter: false, actions: [] }, contactPoints: [{ kind: "phone", value: "+61 3 0000 0000" }] } }));
    expect(e?.collector).toBe("page");
    expect(e?.claim).toContain("contact form");
    expect(e?.claim).toContain("+61 3 0000 0000");
    expect(e?.sourceUrl).toBe("https://acme.example/contact");
  });

  it("cites a broken, thin or inaccessible page", () => {
    expect(pageEvidence(page({ status: 404 }))?.claim).toContain("HTTP 404");
    expect(pageEvidence(page({ extracted: { wordCount: 40 } }))?.claim).toContain("40 words");
    expect(pageEvidence(page({ extracted: { images: { total: 5, missingAlt: 3, srcs: [] } } }))?.claim).toContain("3/5 images without alt text");
    expect(pageEvidence(page({ extracted: { h1: [] } }))?.claim).toContain("no H1");
    expect(pageEvidence(page({ extracted: { viewport: undefined } }))?.claim).toContain("no viewport meta");
  });

  it("does not pad the evidence with plain healthy pages", () => {
    expect(pageEvidence(page())).toBeNull();
    expect(pageEvidenceBatch([page(), page({ url: "https://acme.example/about" })])).toEqual([]);
  });

  it("never invents a value it could not read", () => {
    const e = pageEvidence(page({ extracted: { forms: { count: 0, hasContactForm: false, hasBooking: false, hasNewsletter: false, actions: [] }, wordCount: 50 } }));
    expect(e?.claim).not.toContain("form");
    expect(e?.claim).not.toContain("phone");
  });
});
