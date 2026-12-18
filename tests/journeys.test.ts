import { describe, expect, it } from "vitest";
import { defaultJourneys, runJourneyOnPage, type JourneySpec } from "../src/research/journeys";

/** Minimal fake page: serves fixed HTML per URL and reports elements like the real evaluator. */
function fakePage(pages: Record<string, string>) {
  let current = "https://example.com/";
  return {
    url: () => current,
    goto: async (url: string) => {
      current = url;
      return null;
    },
    evaluate: async (_fn: unknown, kws: string[]) => {
      const html = pages[current] ?? "";
      const els = [...html.matchAll(/<(a|button)[^>]*href="([^"]*)"[^>]*>([^<]*)</g)].map((m) => ({ text: m[3], href: m[2] }));
      for (const el of els) {
        const hay = `${el.text} ${el.href}`.toLowerCase();
        const kw = kws.find((k) => hay.includes(k));
        if (kw) return { kw, text: el.text, visible: true, href: el.href };
      }
      return null;
    },
  };
}

const contactSpec: JourneySpec = { id: "contact", intent: "I want to contact the business", steps: [{ label: "Find contact details", action: "goto", url: "/", find: ["contact"] }] };

describe("customer journeys", () => {
  it("marks an intent reached when a matching element exists", async () => {
    const r = await runJourneyOnPage(fakePage({ "https://example.com/": '<a href="/contact">Contact us</a>' }), contactSpec, { startUrl: "https://example.com/" });
    expect(r.status).toBe("done");
    expect(r.observations[0].outcome).toBe("reached");
    expect(r.observations[0].matchedText).toBe("Contact us");
    expect(r.deadEnds).toBe(0);
  });
  it("records a dead end when nothing matches", async () => {
    const r = await runJourneyOnPage(fakePage({ "https://example.com/": "<p>Welcome</p>" }), contactSpec, { startUrl: "https://example.com/" });
    expect(r.observations[0].outcome).toBe("not_found");
    expect(r.deadEnds).toBe(1);
  });
  it("refuses cross-site steps", async () => {
    const spec: JourneySpec = { id: "x", intent: "y", steps: [{ label: "offsite", action: "goto", url: "https://evil.example/" }] };
    const r = await runJourneyOnPage(fakePage({}), spec, { startUrl: "https://example.com/" });
    expect(r.observations[0].detail).toMatch(/cross-site/);
  });
  it("ships sensible default intents in English", () => {
    const ids = defaultJourneys().map((j) => j.id);
    expect(ids).toContain("emergency-contact");
    expect(ids).toContain("quote-request");
  });
});
