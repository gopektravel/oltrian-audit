/**
 * AI provider abstraction.
 *
 * The application only ever talks to `AiProvider`. Two implementations:
 *  - OpenCodeCliProvider (default): runs `opencode run --standalone --format json`
 *    as an isolated subprocess per request. Verified working on the VPS.
 *  - OpenAiCompatProvider: any OpenAI-compatible HTTP endpoint (for portable deploys).
 *
 * Structured output: the caller passes a Zod schema; the raw text is parsed
 * (tolerating fenced JSON), validated, and on failure the model is asked once to
 * repair it. Every call returns usage accounting.
 */

import { spawn } from "node:child_process";
import type { z } from "zod";

export interface AiMessage {
  role: "system" | "user" | "assistant";
  content: string;
}

export interface AiRequest {
  messages: AiMessage[];
  model?: string;
  temperature?: number;
  maxOutputTokens?: number;
  timeoutMs?: number;
  /** Label for logs/usage ("web", "spark", "synthesis"...). */
  stage?: string;
}

export interface AiUsage {
  provider: string;
  model: string;
  inputTokens: number;
  outputTokens: number;
  cost: number;
  durationMs: number;
  sessionId?: string;
}

export interface AiResponse {
  text: string;
  usage: AiUsage;
  raw?: unknown;
}

export interface AiProvider {
  readonly name: string;
  complete(req: AiRequest): Promise<AiResponse>;
}

export class AiError extends Error {
  constructor(
    message: string,
    readonly kind: "timeout" | "rate_limit" | "provider" | "invalid_output" | "schema",
    readonly retryable: boolean,
  ) {
    super(message);
    this.name = "AiError";
  }
}

// ---------------------------------------------------------------- OpenCode CLI

interface OpenCodeEvent {
  type: string;
  sessionID?: string;
  part?: {
    type?: string;
    text?: string;
    reason?: string;
    cost?: number;
    tokens?: { input?: number; output?: number };
    error?: { name?: string; message?: string };
  };
}

export interface OpenCodeCliOptions {
  binary?: string;
  model?: string;
  fallbacks?: string[];
  cwd?: string;
  timeoutMs?: number;
  agent?: string;
  env?: NodeJS.ProcessEnv;
}

/** Parse the JSONL event stream emitted by `opencode run --format json`. */
export function parseOpenCodeOutput(stdout: string): { text: string; sessionId?: string; cost: number; inputTokens: number; outputTokens: number; error?: string } {
  let text = "";
  let sessionId: string | undefined;
  let cost = 0;
  let inputTokens = 0;
  let outputTokens = 0;
  let error: string | undefined;
  for (const line of stdout.split("\n")) {
    const trimmed = line.trim();
    if (!trimmed.startsWith("{")) continue;
    let ev: OpenCodeEvent;
    try {
      ev = JSON.parse(trimmed) as OpenCodeEvent;
    } catch {
      continue;
    }
    if (ev.sessionID) sessionId = ev.sessionID;
    if (ev.type === "text" && ev.part?.text) text += ev.part.text;
    if (ev.type === "step_finish") {
      cost += ev.part?.cost ?? 0;
      inputTokens += ev.part?.tokens?.input ?? 0;
      outputTokens += ev.part?.tokens?.output ?? 0;
    }
    if (ev.type === "error" || ev.part?.error) {
      error = ev.part?.error?.message ?? ev.part?.error?.name ?? "provider error";
    }
  }
  return { text: text.trim(), sessionId, cost, inputTokens, outputTokens, error };
}

/** Environment variables the AI subprocess may inherit. Everything else (operator
 * token, database URL, API keys) is withheld so a prompt-injected page cannot read
 * or exfiltrate them through the model process. */
export function aiSubprocessEnv(base: NodeJS.ProcessEnv = process.env): Record<string, string> {
  const allowed = ["HOME", "PATH", "USER", "LOGNAME", "SHELL", "LANG", "LC_ALL", "TERM", "TMPDIR", "XDG_CONFIG_HOME", "XDG_DATA_HOME", "XDG_CACHE_HOME", "XDG_STATE_HOME", "OPENCODE_CONFIG", "OPENCODE_CONFIG_DIR"];
  const out: Record<string, string> = {};
  for (const k of allowed) if (base[k] !== undefined) out[k] = base[k] as string;
  // Model selection is configuration, not a secret.
  for (const k of ["AI_MODEL", "AI_MODEL_FALLBACKS", "OPENCODE_DISABLE_MODELS_FETCH"]) if (base[k] !== undefined) out[k] = base[k] as string;
  return out;
}

export class OpenCodeCliProvider implements AiProvider {
  readonly name = "opencode";
  private readonly opts: OpenCodeCliOptions;

  constructor(opts: OpenCodeCliOptions = {}) {
    this.opts = opts;
  }

  private modelChain(): string[] {
    const primary = this.opts.model ?? process.env.AI_MODEL ?? "opencode/subq-savant-1.4-free";
    const fallbacks = this.opts.fallbacks ?? (process.env.AI_MODEL_FALLBACKS ?? "").split(",").map((s) => s.trim()).filter(Boolean);
    return [primary, ...fallbacks.filter((f) => f !== primary)];
  }

  async complete(req: AiRequest): Promise<AiResponse> {
    const chain = req.model ? [req.model, ...this.modelChain().filter((m) => m !== req.model)] : this.modelChain();
    let lastErr: AiError | null = null;
    for (const model of chain) {
      try {
        return await this.runOnce(req, model);
      } catch (e) {
        const err = e instanceof AiError ? e : new AiError((e as Error).message, "provider", true);
        lastErr = err;
        if (!err.retryable) throw err;
      }
    }
    throw lastErr ?? new AiError("no model available", "provider", false);
  }

  private runOnce(req: AiRequest, model: string): Promise<AiResponse> {
    const timeoutMs = req.timeoutMs ?? Number(process.env.AI_TIMEOUT_MS ?? 240_000);
    const binary = this.opts.binary ?? "opencode";
    const prompt = buildPrompt(req.messages);
    const args = ["run", "--standalone", "--format", "json", "-m", model];
    if (this.opts.agent) args.push("--agent", this.opts.agent);
    args.push(prompt);

    const started = Date.now();
    return new Promise((resolve, reject) => {
      const child = spawn(binary, args, {
        cwd: this.opts.cwd ?? process.cwd(),
        // Withhold secrets from the model subprocess; it only needs its own config.
        env: { ...aiSubprocessEnv(), ...(this.opts.env ?? {}), OPENCODE_TERMINAL: "1" } as NodeJS.ProcessEnv,
        stdio: ["ignore", "pipe", "pipe"],
      });
      let stdout = "";
      let stderr = "";
      const timer = setTimeout(() => {
        child.kill("SIGKILL");
        reject(new AiError(`AI call timed out after ${timeoutMs}ms`, "timeout", true));
      }, timeoutMs);
      child.stdout.on("data", (d: Buffer) => {
        stdout += d.toString();
        if (stdout.length > 8_000_000) child.kill("SIGKILL");
      });
      child.stderr.on("data", (d: Buffer) => (stderr += d.toString()));
      child.on("error", (e) => {
        clearTimeout(timer);
        reject(new AiError(`failed to spawn ${binary}: ${e.message}`, "provider", false));
      });
      child.on("close", (code) => {
        clearTimeout(timer);
        const parsed = parseOpenCodeOutput(stdout);
        if (parsed.error) {
          const rate = /rate limit|usage limit|quota/i.test(parsed.error);
          return reject(new AiError(parsed.error, rate ? "rate_limit" : "provider", true));
        }
        if (!parsed.text) {
          return reject(new AiError(`empty AI response (exit ${code}): ${stderr.slice(-300)}`, "provider", true));
        }
        resolve({
          text: parsed.text,
          usage: {
            provider: "opencode",
            model,
            inputTokens: parsed.inputTokens,
            outputTokens: parsed.outputTokens,
            cost: parsed.cost,
            durationMs: Date.now() - started,
            sessionId: parsed.sessionId,
          },
        });
      });
    });
  }
}

export function buildPrompt(messages: AiMessage[]): string {
  // opencode run takes one message; fold system + history into a single prompt.
  const parts = messages.map((m) => (m.role === "system" ? `SYSTEM:\n${m.content}` : m.role === "assistant" ? `ASSISTANT:\n${m.content}` : m.content));
  return parts.join("\n\n---\n\n");
}

// ---------------------------------------------------------------- OpenAI-compatible

export interface OpenAiCompatOptions {
  baseUrl?: string;
  apiKey?: string;
  model?: string;
}

export class OpenAiCompatProvider implements AiProvider {
  readonly name = "openai-compatible";
  constructor(private readonly opts: OpenAiCompatOptions = {}) {}

  async complete(req: AiRequest): Promise<AiResponse> {
    const baseUrl = this.opts.baseUrl ?? process.env.AI_BASE_URL;
    const apiKey = this.opts.apiKey ?? process.env.AI_API_KEY;
    const model = req.model ?? this.opts.model ?? process.env.AI_MODEL;
    if (!baseUrl || !model) throw new AiError("AI_BASE_URL and model are required", "provider", false);
    const started = Date.now();
    const res = await fetch(`${baseUrl.replace(/\/$/, "")}/chat/completions`, {
      method: "POST",
      headers: { "content-type": "application/json", ...(apiKey ? { authorization: `Bearer ${apiKey}` } : {}) },
      body: JSON.stringify({
        model,
        messages: req.messages,
        temperature: req.temperature ?? 0.2,
        max_tokens: req.maxOutputTokens,
      }),
      signal: AbortSignal.timeout(req.timeoutMs ?? Number(process.env.AI_TIMEOUT_MS ?? 240_000)),
    }).catch((e: Error) => {
      throw new AiError(e.message, e.name === "TimeoutError" ? "timeout" : "provider", true);
    });
    if (!res.ok) {
      const body = await res.text().catch(() => "");
      throw new AiError(`provider ${res.status}: ${body.slice(0, 300)}`, res.status === 429 ? "rate_limit" : "provider", res.status === 429 || res.status >= 500);
    }
    const data = (await res.json()) as {
      choices?: { message?: { content?: string } }[];
      usage?: { prompt_tokens?: number; completion_tokens?: number };
    };
    const text = data.choices?.[0]?.message?.content?.trim() ?? "";
    if (!text) throw new AiError("empty response", "provider", true);
    return {
      text,
      usage: {
        provider: this.name,
        model,
        inputTokens: data.usage?.prompt_tokens ?? 0,
        outputTokens: data.usage?.completion_tokens ?? 0,
        cost: 0,
        durationMs: Date.now() - started,
      },
    };
  }
}

// ---------------------------------------------------------------- factory

export function createAiProvider(env: NodeJS.ProcessEnv = process.env): AiProvider {
  const kind = env.AI_PROVIDER ?? "opencode";
  if (kind === "openai-compatible") return new OpenAiCompatProvider();
  return new OpenCodeCliProvider({ model: env.AI_MODEL, cwd: env.AUDIT_AI_CWD });
}

// ---------------------------------------------------------------- structured output

/** Extract the first JSON object/array from text that may contain prose or fences. */
export function extractJson(text: string): unknown {
  const fenced = text.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const candidate = fenced ? fenced[1] : text;
  const start = candidate.search(/[{[]/);
  if (start === -1) throw new AiError("no JSON found in output", "invalid_output", true);
  const open = candidate[start];
  const close = open === "{" ? "}" : "]";
  // scan respecting strings for the matching close
  let depth = 0;
  let inString = false;
  let escape = false;
  for (let i = start; i < candidate.length; i++) {
    const ch = candidate[i];
    if (inString) {
      if (escape) escape = false;
      else if (ch === "\\") escape = true;
      else if (ch === '"') inString = false;
      continue;
    }
    if (ch === '"') inString = true;
    else if (ch === open) depth++;
    else if (ch === close) {
      depth--;
      if (depth === 0) {
        const slice = candidate.slice(start, i + 1);
        try {
          return JSON.parse(slice);
        } catch (e) {
          throw new AiError(`invalid JSON: ${(e as Error).message}`, "invalid_output", true);
        }
      }
    }
  }
  throw new AiError("unbalanced JSON in output", "invalid_output", true);
}

export interface StructuredOptions<T> {
  schema: z.ZodType<T>;
  /** Extra attempt asking the model to repair invalid output. */
  repairAttempt?: boolean;
  maxAttempts?: number;
}

/** Call the provider and validate against a Zod schema, repairing once if needed. */
export async function completeStructured<T>(
  provider: AiProvider,
  req: AiRequest,
  opts: StructuredOptions<T>,
): Promise<{ data: T; usage: AiUsage; text: string }> {
  const maxAttempts = opts.maxAttempts ?? 2;
  let messages = req.messages;
  let lastErr: unknown = null;
  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    const res = await provider.complete({ ...req, messages });
    try {
      const data = opts.schema.parse(extractJson(res.text));
      return { data, usage: res.usage, text: res.text };
    } catch (e) {
      lastErr = e;
      if (attempt === maxAttempts) break;
      messages = [
        ...req.messages,
        { role: "assistant", content: res.text.slice(0, 4000) },
        {
          role: "user",
          content: `Your previous output did not match the required JSON schema. Error: ${(e as Error).message.slice(0, 500)}. Respond again with ONLY valid JSON that matches the schema exactly.`,
        },
      ];
    }
  }
  throw new AiError(`structured output failed: ${(lastErr as Error)?.message ?? "unknown"}`, "schema", true);
}
