import { describe, expect, it } from "vitest";
import { z } from "zod";
import { AiError, completeStructured, extractJson, parseOpenCodeOutput, type AiProvider, type AiRequest, type AiResponse } from "../src/ai/provider";

describe("parseOpenCodeOutput", () => {
  it("concatenates text parts and sums usage", () => {
    const stdout = [
      JSON.stringify({ type: "step_start", sessionID: "ses_1", part: { type: "step-start" } }),
      JSON.stringify({ type: "text", sessionID: "ses_1", part: { type: "text", text: "Hello " } }),
      JSON.stringify({ type: "text", sessionID: "ses_1", part: { type: "text", text: "world" } }),
      JSON.stringify({ type: "step_finish", part: { reason: "stop", cost: 0.01, tokens: { input: 100, output: 5 } } }),
    ].join("\n");
    const parsed = parseOpenCodeOutput(stdout);
    expect(parsed.text).toBe("Hello world");
    expect(parsed.sessionId).toBe("ses_1");
    expect(parsed.cost).toBeCloseTo(0.01);
    expect(parsed.inputTokens).toBe(100);
  });
  it("ignores noise lines", () => {
    expect(parseOpenCodeOutput("not json\n{broken\n").text).toBe("");
  });
});

describe("extractJson", () => {
  it("reads plain JSON", () => {
    expect(extractJson('{"a":1}')).toEqual({ a: 1 });
  });
  it("reads fenced JSON with prose", () => {
    expect(extractJson('Here you go:\n```json\n{"a":[1,2]}\n```\nDone')).toEqual({ a: [1, 2] });
  });
  it("respects strings containing braces", () => {
    expect(extractJson('prefix {"x":"a } b","y":2} suffix')).toEqual({ x: "a } b", y: 2 });
  });
  it("throws on no JSON", () => {
    expect(() => extractJson("nothing here")).toThrow(AiError);
  });
});

class FakeProvider implements AiProvider {
  readonly name = "fake";
  calls: AiRequest[] = [];
  constructor(private readonly outputs: string[]) {}
  async complete(req: AiRequest): Promise<AiResponse> {
    this.calls.push(req);
    const text = this.outputs[Math.min(this.calls.length - 1, this.outputs.length - 1)];
    return { text, usage: { provider: "fake", model: "fake", inputTokens: 1, outputTokens: 1, cost: 0, durationMs: 1 } };
  }
}

describe("completeStructured", () => {
  const schema = z.object({ score: z.number(), summary: z.string() });

  it("returns validated data", async () => {
    const p = new FakeProvider(['{"score": 7, "summary": "ok"}']);
    const out = await completeStructured(p, { messages: [{ role: "user", content: "x" }] }, { schema });
    expect(out.data.score).toBe(7);
  });

  it("repairs invalid output once", async () => {
    const p = new FakeProvider(['{"score": "not a number"}', '{"score": 3, "summary": "fixed"}']);
    const out = await completeStructured(p, { messages: [{ role: "user", content: "x" }] }, { schema });
    expect(out.data.score).toBe(3);
    expect(p.calls.length).toBe(2);
    expect(p.calls[1].messages.at(-1)?.content).toMatch(/did not match/i);
  });

  it("throws after exhausting attempts", async () => {
    const p = new FakeProvider(["garbage", "still garbage"]);
    await expect(completeStructured(p, { messages: [{ role: "user", content: "x" }] }, { schema })).rejects.toThrow(AiError);
  });
});
