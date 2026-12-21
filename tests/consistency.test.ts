import { describe, expect, it } from "vitest";
import { contradictionEvidence, findContradictions, normalisePhone } from "../src/research/consistency";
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

describe("cross-page consistency", () => {
  it("normalises phone formats before comparing", () => {
    expect(normalisePhone("(07) 3266 1234")).toBe(normalisePhone("+61 7 3266 1234"));
    expect(normalisePhone("123")).toBeUndefined();
  });

  it("finds two different phone numbers across pages and cites both", () => {
    const pages = [
      page("https://acme.example/", { contactPoints: [{ kind: "phone", value: "(07) 3266 1234" }] }),
      page("https://acme.example/contact", { links: { internal: [], external: [], mailto: [], tel: ["tel:+61400111222"] } }),
    ];
    const found = findContradictions(pages);
    const phone = found.find((c) => c.kind === "phone");
    expect(phone).toBeDefined();
    expect(phone!.sides).toHaveLength(2);
    expect(phone!.detail).toContain("https://acme.example/");
  });

  it("does not report one number written two ways", () => {
    const pages = [
      page("https://acme.example/", { contactPoints: [{ kind: "phone", value: "(07) 3266 1234" }] }),
      page("https://acme.example/contact", { links: { internal: [], external: [], mailto: [], tel: ["tel:+61732661234"] } }),
    ];
    expect(findContradictions(pages).find((c) => c.kind === "phone")).toBeUndefined();
  });

  it("flags 24/7 on one page against listed hours on another", () => {
    const pages = [
      page("https://acme.example/", { textContent: "We are open 24/7 for emergencies." }),
      page("https://acme.example/contact", { textContent: "Opening hours: Mon-Fri 8:00-17:00" }),
    ];
    expect(findContradictions(pages).map((c) => c.kind)).toContain("opening-hours");
  });

  it("reports a repeated H1 across three pages but not two", () => {
    const same = { h1: ["Welcome to Acme"] };
    const three = [page("https://a.example/", same), page("https://a.example/x", same), page("https://a.example/y", same)];
    const two = [page("https://a.example/", same), page("https://a.example/x", same)];
    expect(findContradictions(three).map((c) => c.kind)).toContain("h1");
    expect(findContradictions(two).map((c) => c.kind)).not.toContain("h1");
  });

  it("flags http links on an https page", () => {
    const pages = [page("https://acme.example/", { links: { internal: ["http://acme.example/about"], external: [], mailto: [], tel: [] } })];
    expect(findContradictions(pages).map((c) => c.kind)).toContain("http-links");
  });

  it("returns nothing for a consistent single page and builds evidence rows", () => {
    const pages = [page("https://acme.example/", { h1: ["Acme"], textContent: "Mon-Fri 9-5" })];
    expect(findContradictions(pages)).toEqual([]);
    const ev = contradictionEvidence(pages);
    expect(ev).toEqual([]);
    const withPhone = contradictionEvidence([
      page("https://acme.example/", { contactPoints: [{ kind: "phone", value: "0732661234" }] }),
      page("https://acme.example/contact", { contactPoints: [{ kind: "phone", value: "07400111222" }] }),
    ]);
    expect(withPhone).toHaveLength(1);
    expect(withPhone[0]).toMatchObject({ collector: "consistency", confidence: "verified" });
  });
});
