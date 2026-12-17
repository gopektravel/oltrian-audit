/**
 * Local Lighthouse analysis - free, no paid API.
 *
 * Lighthouse runs in a plain Node child process (scripts/lighthouse-run.mjs)
 * because bundler wrappers around the Lighthouse module break its internal
 * closure compilation. Chromium comes from the Playwright installation.
 * Runs are sequential (one Chrome at a time) so a 6-core VPS is never overwhelmed.
 */

import { execFile } from "node:child_process";
import path from "node:path";

export interface LighthouseResult {
  status: "done" | "failed" | "unavailable";
  url?: string;
  scores?: { performance?: number; accessibility?: number; seo?: number; bestPractices?: number };
  metrics?: { lcpMs?: number; fcpMs?: number; cls?: number; tbtMs?: number; speedIndexMs?: number };
  opportunities?: { id: string; title: string; savingsMs?: number; score?: number }[];
  error?: string;
}

export async function runLighthouse(url: string, opts: { timeoutMs?: number; preset?: "mobile" | "desktop"; cwd?: string } = {}): Promise<LighthouseResult> {
  const cwd = opts.cwd ?? process.cwd();
  const script = path.join(cwd, "scripts", "lighthouse-run.mjs");
  const timeoutMs = opts.timeoutMs ?? Number(process.env.LIGHTHOUSE_TIMEOUT_MS ?? 180_000);
  return new Promise((resolve) => {
    execFile(
      process.execPath,
      [script, url, opts.preset ?? "mobile"],
      { cwd, timeout: timeoutMs + 30_000, maxBuffer: 4_000_000, env: process.env },
      (err, stdout) => {
        if (err && !stdout) {
          resolve({ status: "failed", error: err.message });
          return;
        }
        try {
          const parsed = JSON.parse(stdout.trim().split("\n").at(-1) ?? "{}") as LighthouseResult;
          resolve(parsed);
        } catch {
          resolve({ status: "failed", error: "could not parse Lighthouse output" });
        }
      },
    );
  });
}
