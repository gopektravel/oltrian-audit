import { describe, expect, it } from "vitest";
import { convert, parseEcbXml } from "../src/research/collectors/ecb";
import { domainIntel } from "../src/research/collectors/domain";
import { matchFingerprints, FINGERPRINTS } from "../src/research/extract/fingerprints";
import { haversine, osmTagsFor, researchGeo, sameTrade, competitorsFromPlaces } from "../src/research/collectors/osm";
import { selectBestPlace } from "../src/research/collectors/places";
import { parseMapsPlace, resolveMapsLink } from "../src/research/collectors/maps-link";
import { validateStructuredData } from "../src/research/extract/structured-data";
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
  it("never frames a different trade as a competitor", () => {
    // The real plumber audit surveyed Bunnings (hardware retail) as "competitors".
    expect(sameTrade("Plumbing", "doityourself")).toBe(false);
    expect(sameTrade("Plumbing", "plumber")).toBe(true);
    expect(sameTrade("Dental clinic", "dentist")).toBe(true);
    expect(sameTrade("Dental clinic", "pharmacy")).toBe(false);
    // Unknown on either side stays inclusive instead of dropping everyone.
    expect(sameTrade(undefined, "plumber")).toBe(true);
    expect(sameTrade("Plumbing", undefined)).toBe(true);
    const competitors = competitorsFromPlaces(
      [
        { name: "Bunnings Warehouse", category: "doityourself", website: "https://bunnings.com.au", distanceMeters: 300 },
        { name: "McKay Plumbing", category: "plumber", website: "https://mckay.example", distanceMeters: 900 },
      ],
      "Plumb Well Solutions",
      6,
      "Plumbing",
    );
    expect(competitors.map((c) => c.name)).toEqual(["McKay Plumbing"]);
  });
});

describe("places identity selection", () => {
  const place = (name: string, address: string, reviews = 10) => ({
    displayName: { text: name },
    formattedAddress: address,
    userRatingCount: reviews,
  });
  it("picks the exact business over a more prominent unrelated first result", () => {
    const best = selectBestPlace(
      [place("Van Damme Bakery Group", "Antwerp, Belgium", 900), place("Bakkerij Van Damme", "Bruges, Belgium", 40)],
      "Bakkerij Van Damme",
      "Bruges",
    );
    expect(best?.displayName?.text).toBe("Bakkerij Van Damme");
  });
  it("rejects candidates without a convincing identity match", () => {
    const best = selectBestPlace([place("Some Other Shop", "Ghent, Belgium")], "Klein & Groen", "Ghent");
    expect(best).toBeNull();
  });
  it("prefers the branch matching the location", () => {
    const best = selectBestPlace(
      [place("Haven Legal", "Rotterdam, Netherlands", 200), place("Haven Legal", "Ghent, Belgium", 50)],
      "Haven Legal",
      "Ghent",
    );
    expect(best?.formattedAddress).toContain("Ghent");
  });
});

describe("maps link parsing", () => {
  it("extracts the business name and coordinates from a Maps URL", () => {
    const p = parseMapsPlace("https://www.google.com/maps/place/Bakkerij+Van+Damme/@51.205,3.225,17z/data=!4m6");
    expect(p?.name).toBe("Bakkerij Van Damme");
    expect(p?.lat).toBeCloseTo(51.205);
    expect(p?.lng).toBeCloseTo(3.225);
  });
  it("ignores non-Google URLs", () => {
    expect(parseMapsPlace("https://example.com/maps/place/Whatever")).toBeNull();
  });
  it("resolves a short link through its redirect", async () => {
    const p = await resolveMapsLink("https://maps.app.goo.gl/abc", {
      fetchImpl: async () => ({ finalUrl: "https://www.google.com/maps/place/Haven+Legal/@51.05,3.72,15z" }),
    });
    expect(p?.name).toBe("Haven Legal");
  });
});

describe("structured data validation", () => {
  const bakery = {
    "@context": "https://schema.org",
    "@graph": [
      { "@type": "WebSite", name: "Bakkerij Van Damme", url: "https://bakkerijvandamme.be" },
      { "@type": "Bakery", name: "Bakkerij Van Damme", telephone: "+32 50 123 456", address: { "@type": "PostalAddress", streetAddress: "Markt 1", addressLocality: "Bruges", postalCode: "8000", addressCountry: "BE" }, openingHoursSpecification: [{ "@type": "OpeningHoursSpecification", dayOfWeek: "Mo" }] },
    ],
  };
  it("accepts a complete LocalBusiness graph", () => {
    const r = validateStructuredData([bakery], { phones: ["+3250123456"] });
    expect(r.hasLocalBusiness).toBe(true);
    expect(r.types).toContain("Bakery");
    expect(r.issues.filter((i) => i.severity === "high")).toEqual([]);
    expect(r.score).toBeGreaterThan(0.7);
  });
  it("flags a missing telephone and inconsistent NAP", () => {
    const noPhone = { "@type": "Dentist", name: "Molaris", address: { "@type": "PostalAddress", streetAddress: "A", addressLocality: "Ghent", postalCode: "9000", addressCountry: "BE" }, telephone: "+32 9 000 0000" };
    const r = validateStructuredData([noPhone], { phones: ["+32 9 111 1111"] });
    expect(r.issues.map((i) => i.property)).toContain("telephone");
    expect(r.issues.some((i) => /does not appear/.test(i.message))).toBe(true);
  });
  it("reports no data honestly", () => {
    const r = validateStructuredData([]);
    expect(r.score).toBe(0);
    expect(r.issues[0].severity).toBe("high");
  });
});

describe("geo research with known coordinates", () => {
  it("uses coordinates directly and never geocodes them as a place name", async () => {
    let called = 0;
    const fakeFetch = (async () => {
      called++;
      return new Response('{"elements": []}', { status: 200, headers: { "content-type": "application/json" } });
    }) as unknown as typeof fetch;
    const out = await researchGeo("Bakkerij Van Damme", undefined, "Bakery", { fetchImpl: fakeFetch, coordinates: { lat: 51.2049, lng: 3.2247 } });
    expect(out.status).toBe("done");
    expect(out.location).toMatchObject({ lat: 51.2049, lon: 3.2247 });
    // Only the Overpass query ran - no Nominatim geocode.
    expect(called).toBe(1);
  });
});
