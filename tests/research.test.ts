import { describe, expect, it } from "vitest";
import { convert, parseEcbXml } from "../src/research/collectors/ecb";
import { domainIntel } from "../src/research/collectors/domain";
import { matchFingerprints, FINGERPRINTS } from "../src/research/extract/fingerprints";
import { haversine, osmTagsFor } from "../src/research/collectors/osm";
import { summarizeAiVisibility } from "../src/research/collectors/crawler";

describe("AI search visibility", () => {
  it("is open when robots.txt is absent", () => {
    const v = summarizeAiVisibility(undefined, false);
    expect(v.verdict).toBe("open");
    expect(v.aiCrawlersBlocked).toEqual([]);
  });
  it("detects blocked AI crawlers", () => {
    const robots = "User-agent: GPTBot\nDisallow: /\n\nUser-agent: CCBot\nDisallow: /\n";
    const v = summarizeAiVisibility(robots, true);
    expect(v.aiCrawlersBlocked).toContain("GPTBot");
    expect(v.aiCrawlersBlocked).toContain("CCBot");
    expect(v.verdict).toBe("partly-blocked");
    expect(v.llmsTxt).toBe(true);
  });
  it("is open when robots only blocks other paths", () => {
    const v = summarizeAiVisibility("User-agent: GPTBot\nDisallow: /admin/\n", false);
    expect(v.aiCrawlersBlocked).toEqual([]);
    expect(v.verdict).toBe("open");
  });
});

describe("ECB rates", () => {
  const xml = `<Cube time='2026-12-16'><Cube currency='USD' rate='1.17'/><Cube currency='GBP' rate='0.87'/></Cube>`;
  it("parses rates", () => {
    const r = parseEcbXml(xml);
    expect(r.date).toBe("2026-12-16");
    expect(r.rates.USD).toBe(1.17);
    expect(r.rates.EUR).toBe(1);
  });
  it("converts explicitly and refuses unknown currencies", () => {
    const r = parseEcbXml(xml);
    expect(convert(100, "EUR", "USD", r)).toBe(117);
    expect(() => convert(1, "XYZ", "EUR", r)).toThrow();
  });
});

describe("domain intelligence", () => {
  it("rejects IPs and localhost", async () => {
    expect((await domainIntel("http://127.0.0.1")).status).toBe("failed");
    expect((await domainIntel("http://localhost")).status).toBe("failed");
  });
  it("reads real DNS records", { timeout: 30_000 }, async () => {
    const r = await domainIntel("https://oltrian.com");
    expect(r.status).toBe("done");
    expect(r.domain).toBe("oltrian.com");
    expect(r.records.some((x) => x.type === "A" || x.type === "AAAA")).toBe(true);
    expect(r.records.some((x) => x.type === "NS")).toBe(true);
    expect(r.emailAuth).toBeDefined();
  });
});

describe("technology fingerprints", () => {
  it("has unique names", () => {
    const names = FINGERPRINTS.map((f) => f.name);
    expect(new Set(names).size).toBe(names.length);
  });
  it("matches known stacks", () => {
    const m = matchFingerprints({
      html: '<script src="/_next/static/x.js"></script><script src="https://cdn.shopify.com/s/files/x.js"></script>',
      headers: { server: "nginx/1.24", "x-powered-by": "PHP/8.2" },
      scripts: ["/_next/static/x.js"],
    });
    const names = m.map((t) => t.name);
    expect(names).toContain("Next.js");
    expect(names).toContain("Shopify");
    expect(names).toContain("nginx");
    expect(names).toContain("PHP");
  });
  it("matches header-only fingerprints from headers", () => {
    const m = matchFingerprints({ html: "", headers: { "cf-ray": "x", server: "cloudflare" }, scripts: [] });
    expect(m.map((t) => t.name)).toContain("Cloudflare");
  });
});

describe("OSM helpers", () => {
  it("maps industries to OSM tags", () => {
    expect(osmTagsFor("Dental clinic").join()).toMatch(/dentist/);
    expect(osmTagsFor("Plumbing").join()).toMatch(/plumber/);
    expect(osmTagsFor(undefined).length).toBeGreaterThan(0);
  });
  it("computes distances", () => {
    // Ghent to Brussels ~ 48 km
    const d = haversine(51.05, 3.72, 50.85, 4.35);
    expect(d).toBeGreaterThan(45_000);
    expect(d).toBeLessThan(55_000);
  });
});
