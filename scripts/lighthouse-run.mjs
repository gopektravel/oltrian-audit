/**
 * Standalone Lighthouse runner (plain Node ESM - run WITHOUT tsx, because
 * esbuild's keepNames wrapper breaks Lighthouse's internal function compilation).
 *
 * Usage: node scripts/lighthouse-run.mjs <url> [mobile|desktop]
 * Prints one JSON object to stdout.
 */

import lighthouse from "lighthouse";
import { launch } from "chrome-launcher";
import { chromium } from "playwright";

const url = process.argv[2];
const preset = process.argv[3] === "desktop" ? "desktop" : "mobile";
const timeoutMs = Number(process.env.LIGHTHOUSE_TIMEOUT_MS ?? 150000);

if (!url) {
  console.log(JSON.stringify({ status: "failed", error: "missing url" }));
  process.exit(0);
}

let exe = process.env.CHROME_PATH;
if (!exe) {
  try {
    exe = chromium.executablePath();
  } catch {
    exe = undefined;
  }
}
if (!exe) {
  console.log(JSON.stringify({ status: "unavailable", error: "no Chromium executable" }));
  process.exit(0);
}

let chrome;
try {
  chrome = await launch({ chromePath: exe, chromeFlags: ["--headless=new", "--no-sandbox", "--disable-dev-shm-usage", "--disable-gpu"] });
  const result = await Promise.race([
    lighthouse(url, {
      port: chrome.port,
      output: "json",
      logLevel: "error",
      onlyCategories: ["performance", "accessibility", "seo", "best-practices"],
      formFactor: preset,
      ...(preset === "desktop" ? { screenEmulation: { mobile: false, width: 1350, height: 940, deviceScaleFactor: 1, disabled: false } } : {}),
      throttlingMethod: "simulate",
    }),
    new Promise((_, reject) => setTimeout(() => reject(new Error(`Lighthouse timed out after ${timeoutMs}ms`)), timeoutMs)),
  ]);
  const lhr = result.lhr;
  const cat = (id) => lhr.categories[id]?.score ?? undefined;
  const num = (id) => (typeof lhr.audits[id]?.numericValue === "number" ? lhr.audits[id].numericValue : undefined);
  const opportunities = Object.values(lhr.audits)
    .filter((a) => a.details && typeof a.details.overallSavingsMs === "number" && a.details.overallSavingsMs > 100)
    .map((a) => ({ id: a.id, title: a.title, savingsMs: a.details.overallSavingsMs, score: a.score ?? undefined }))
    .slice(0, 10);
  console.log(
    JSON.stringify({
      status: "done",
      url,
      scores: { performance: cat("performance"), accessibility: cat("accessibility"), seo: cat("seo"), bestPractices: cat("best-practices") },
      metrics: { lcpMs: num("largest-contentful-paint"), fcpMs: num("first-contentful-paint"), cls: num("cumulative-layout-shift"), tbtMs: num("total-blocking-time"), speedIndex: num("speed-index") },
      opportunities,
    }),
  );
} catch (e) {
  console.log(JSON.stringify({ status: "failed", error: String(e?.message ?? e) }));
} finally {
  if (chrome) await chrome.kill();
}
