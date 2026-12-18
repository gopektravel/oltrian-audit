import { describe, expect, it } from "vitest";
import { runMessagingAnalysis } from "../src/ai/messaging";
import { analyzeMessaging } from "../src/research/messaging";
import type { AiProvider, AiRequest, AiResponse } from "../src/ai/provider";

/** Provider that answers with a fixed payload (the first response wins). */
class FixedProvider implements AiProvider {
  readonly name = "fixed";
  constructor(private readonly payload: unknown) {}
  async complete(_req: AiRequest): Promise<AiResponse> {
    return { text: JSON.stringify(this.payload), usage: { provider: "fixed", model: "fixed", inputTokens: 1, outputTokens: 1, cost: 0, durationMs: 1 } };
  }
}

const analysis = analyzeMessaging({ h1: ["We are a plumbing company"], headings: [], primaryCtas: ["Contact us"], sampleText: "Quality solutions." });

describe("messaging rewrite pass", () => {
  it("returns concrete rewrites bound to the real wording", async () => {
    const provider = new FixedProvider({
      summary: "Hero is company-centric.",
      rewrites: [{ where: "homepage hero", current: "We are a plumbing company", proposed: "Get your leak fixed without chasing contractors", why: "Leads with the customer's problem." }],
      clarify: [],
      unknowns: [],
    });
    const { rewrite } = await runMessagingAnalysis(provider, { businessName: "Acme", language: "en", analysis, pageText: "We are a plumbing company. Contact us." });
    expect(rewrite.rewrites).toHaveLength(1);
    expect(rewrite.rewrites[0].current).toBe("We are a plumbing company");
    expect(rewrite.rewrites[0].where).toBe("homepage hero");
  });
  it("rejects an empty rewrite list (the deliverable cannot be empty)", async () => {
    const provider = new FixedProvider({ summary: "Nothing to say.", rewrites: [], clarify: [], unknowns: [] });
    await expect(runMessagingAnalysis(provider, { businessName: "Acme", language: "en", analysis, pageText: "x" })).rejects.toThrow();
  });
});
