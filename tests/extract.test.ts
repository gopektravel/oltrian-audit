import { describe, expect, it } from "vitest";
import { extractPage } from "../src/research/extract/html";

const html = `<!doctype html>
<html lang="en">
<head>
  <title>Acme Plumbing - 24/7 emergency service</title>
  <meta name="description" content="Acme Plumbing fixes leaks fast in Ghent." />
  <meta name="viewport" content="width=device-width" />
  <meta property="og:title" content="Acme Plumbing" />
  <meta name="twitter:card" content="summary" />
  <meta name="generator" content="WordPress 6.4" />
  <link rel="stylesheet" href="/style.css" />
  <link rel="icon" href="/favicon.ico" />
  <script type="application/ld+json">{"@context":"https://schema.org","@type":"LocalBusiness","name":"Acme","telephone":"+32 9 123 45 67"}</script>
  <script type="application/ld+json">{not json}</script>
  <script src="https://www.googletagmanager.com/gtag/js?id=G-1"></script>
  <script src="/wp-content/theme.js"></script>
</head>
<body>
  <h1>Plumbing in Ghent</h1>
  <h2>Services</h2>
  <h4>Skipped level</h4>
  <p>We fix leaks and install boilers. Call +32 9 123 45 67 or email hello@acme.be</p>
  <img src="/a.jpg" alt="a plumber" />
  <img src="/b.jpg" />
  <a href="/about">About</a>
  <a href="https://www.facebook.com/acme">FB</a>
  <a href="mailto:hello@acme.be">Mail</a>
  <a href="tel:+3291234567">Call</a>
  <form action="/contact"><input type="email" name="email"/><textarea name="message"></textarea></form>
</body>
</html>`;

describe("extractPage", () => {
  const page = extractPage({ url: "https://acme.be/", status: 200, html, headers: { server: "nginx/1.24", "x-powered-by": "PHP/8.2" } });

  it("extracts metadata", () => {
    expect(page.title).toBe("Acme Plumbing - 24/7 emergency service");
    expect(page.description).toContain("Ghent");
    expect(page.lang).toBe("en");
    expect(page.viewport).toContain("width=device-width");
    expect(page.openGraph.title).toBe("Acme Plumbing");
    expect(page.twitterCard.card).toBe("summary");
    expect(page.metaGenerator).toContain("WordPress");
  });

  it("extracts headings and h1", () => {
    expect(page.h1).toEqual(["Plumbing in Ghent"]);
    expect(page.headings.map((h) => h.level)).toEqual([1, 2, 4]);
  });

  it("parses JSON-LD and records errors", () => {
    expect(page.jsonLd.types).toContain("LocalBusiness");
    expect(page.jsonLd.errors.length).toBe(1);
  });

  it("counts missing alt text", () => {
    expect(page.images.total).toBe(2);
    expect(page.images.missingAlt).toBe(1);
  });

  it("classifies links", () => {
    expect(page.links.internal).toContain("https://acme.be/about");
    expect(page.links.external.join()).toContain("facebook.com");
    expect(page.links.mailto).toContain("hello@acme.be");
    expect(page.links.tel).toContain("+3291234567");
  });

  it("detects forms, tech and analytics", () => {
    expect(page.forms.count).toBe(1);
    expect(page.forms.hasContactForm).toBe(true);
    expect(page.technologies.map((t) => t.name)).toContain("WordPress");
    expect(page.analytics.join()).toMatch(/Google/);
  });

  it("extracts contact points and social links", () => {
    expect(page.contactPoints.some((c) => c.kind === "email" && c.value === "hello@acme.be")).toBe(true);
    expect(page.contactPoints.some((c) => c.kind === "phone")).toBe(true);
    expect(page.socialLinks.join()).toContain("facebook");
  });

  it("strips scripts from text content", () => {
    expect(page.textContent).toContain("We fix leaks");
    expect(page.textContent).not.toContain("googletagmanager");
    expect(page.wordCount).toBeGreaterThan(5);
  });
});
