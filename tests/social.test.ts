import { describe, expect, it } from "vitest";
import { mergeSocialSources, normalisePlatform, researchSocial, sameProfile, socialSourcesFrom } from "../src/research/social";

describe("social presence", () => {
  it("normalises platform names", () => {
    expect(normalisePlatform("twitter.com")).toBe("x");
    expect(normalisePlatform("x.com")).toBe("x");
    expect(normalisePlatform("wa.me")).toBe("whatsapp");
    expect(normalisePlatform("facebook")).toBe("facebook");
  });
  it("dedupes the same profile across www/scheme/trailing slash", () => {
    expect(sameProfile("https://www.instagram.com/acme/", "instagram.com/acme")).toBe(true);
    expect(sameProfile("https://instagram.com/acme", "https://instagram.com/other")).toBe(false);
    const merged = mergeSocialSources([{ platform: "instagram", url: "https://www.instagram.com/acme/", source: "website" }], [{ platform: "instagram", url: "instagram.com/acme", source: "OpenStreetMap" }]);
    expect(merged.get("instagram")).toHaveLength(1);
    expect(merged.get("instagram")![0].source).toBe("website");
  });
  it("collects sources from website, OSM and Places", () => {
    const m = socialSourcesFrom({ websiteLinks: ["https://facebook.com/acme"], osm: [{ platform: "instagram", url: "https://instagram.com/acme" }], places: [{ platform: "tiktok", url: "https://tiktok.com/@acme" }] });
    expect([...m.keys()].sort()).toEqual(["facebook", "instagram", "tiktok"]);
  });
  it("never turns a block into absence", async () => {
    const m = socialSourcesFrom({ osm: [{ platform: "instagram", url: "https://instagram.com/acme" }] });
    const codes: Record<string, number> = { "https://instagram.com/acme": 429 };
    const out = await researchSocial(m, { checkUrl: async (u) => codes[u] ?? 200, platforms: ["instagram", "facebook"] });
    const ig = out.presence.find((p) => p.platform === "instagram")!;
    expect(ig.status).toBe("restricted");
    expect(ig.found).toBe(true);
    expect(out.presence.find((p) => p.platform === "facebook")!.status).toBe("not_found");
    expect(out.summary).toEqual({ found: 1, restricted: 1, notFound: 1 });
  });
  it("verifies a reachable profile and treats network failure as restricted, not missing", async () => {
    const m = socialSourcesFrom({ websiteLinks: ["https://facebook.com/acme", "https://tiktok.com/@acme"] });
    const out = await researchSocial(m, {
      platforms: ["facebook", "tiktok"],
      checkUrl: async (u) => {
        if (u.includes("facebook")) return 200;
        throw new Error("ECONNRESET");
      },
    });
    expect(out.presence.find((p) => p.platform === "facebook")!.status).toBe("verified");
    expect(out.presence.find((p) => p.platform === "tiktok")!.status).toBe("restricted");
  });
});
