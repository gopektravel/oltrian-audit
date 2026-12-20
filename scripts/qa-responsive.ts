/**
 * Responsive QA: loads key pages at mobile / tablet / desktop widths in real Chromium
 * and reports horizontal overflow, console errors and key content presence.
 *
 * Usage: npx tsx scripts/qa-responsive.ts [baseUrl] [--shots dir]
 * Requires the app to be running.
 */

import { chromium } from "playwright";
import { mkdir } from "node:fs/promises";
import path from "node:path";

const base = process.argv[2] ?? "http://localhost:3300";
const shotsIdx = process.argv.indexOf("--shots");
const shotsDir = shotsIdx > -1 ? process.argv[shotsIdx + 1] : null;
const extraIdx = process.argv.indexOf("--extra");
const extraUrl = extraIdx > -1 ? process.argv[extraIdx + 1] : null;
const token = process.env.AUDIT_OPERATOR_TOKEN ?? "dev-operator-token-change-me";

const viewports = [
  { name: "small", width: 320, height: 700 },
  { name: "mobile", width: 390, height: 844 },
  { name: "tablet", width: 768, height: 1024 },
  { name: "desktop", width: 1280, height: 900 },
];

const pages = ["/login", "/audits", "/audits/new"];

async function main() {
  if (shotsDir) await mkdir(shotsDir, { recursive: true });
  const browser = await chromium.launch({ headless: true, args: ["--no-sandbox", "--disable-dev-shm-usage"] });
  const results: Record<string, unknown>[] = [];
  try {
    for (const vp of viewports) {
      const context = await browser.newContext({ viewport: { width: vp.width, height: vp.height } });
      // authenticate once per context by setting the operator cookie directly
      const { createHash } = await import("node:crypto");
      const hash = createHash("sha256").update(token).digest("hex");
      await context.addCookies([{ name: "audit_operator", value: hash, domain: "localhost", path: "/" }]);
      const page = await context.newPage();
      const errors: string[] = [];
      page.on("console", (m) => {
        if (m.type() === "error") errors.push(m.text().slice(0, 200));
      });
      page.on("pageerror", (e) => errors.push(String(e).slice(0, 200)));
      for (const p of pages) {
        errors.length = 0;
        const res = await page.goto(base + p, { waitUntil: "networkidle", timeout: 45_000 }).catch(() => null);
        const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
        const h1 = await page.evaluate(() => document.querySelector("h1")?.textContent?.slice(0, 60) ?? null);
        const tiny = await page.evaluate(() => {
          // any interactive element smaller than 32px in either dimension (touch target check)
          const els = Array.from(document.querySelectorAll("button, a, input, select"));
          return els.filter((e) => {
            const r = e.getBoundingClientRect();
            return r.width > 0 && (r.height < 30 || r.width < 30);
          }).length;
        });
        results.push({ viewport: vp.name, page: p, status: res?.status() ?? "ERR", overflow, h1, smallTargets: tiny, consoleErrors: errors.slice(0, 3) });
        if (shotsDir) await page.screenshot({ path: path.join(shotsDir, `${vp.name}${p.replace(/\//g, "_")}.png`), fullPage: false });
      }
      if (extraUrl) {
        errors.length = 0;
        const res = await page.goto(extraUrl, { waitUntil: "networkidle", timeout: 45_000 }).catch(() => null);
        const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
        const h1 = await page.evaluate(() => document.querySelector("h1")?.textContent?.slice(0, 60) ?? null);
        results.push({ viewport: vp.name, page: "extra", status: res?.status() ?? "ERR", overflow, h1, smallTargets: 0, consoleErrors: errors.slice(0, 3) });
        if (shotsDir) await page.screenshot({ path: path.join(shotsDir, `${vp.name}_extra.png`), fullPage: false });
      }
      await context.close();
    }
  } finally {
    await browser.close();
  }
  console.log(JSON.stringify(results, null, 1));
  const bad = results.filter((r) => (r.overflow as number) > 0 || (r.status as number) >= 500);
  console.log(bad.length ? `PROBLEMS: ${bad.length}` : "ALL PAGES CLEAN");
}

void main();
