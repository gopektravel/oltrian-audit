/**
 * Visual QA: log in with the operator token and screenshot every screen at
 * desktop (1440) and mobile (390) widths into /tmp/opencode/shots.
 * Run alongside the dev server on :3300 (read-only, no DB writes).
 */
import { chromium } from "playwright";
import { mkdir } from "node:fs/promises";
import { createHash } from "node:crypto";

const BASE = "http://localhost:3300";
const OUT = "/tmp/opencode/shots";
const TOKEN = process.env.AUDIT_OPERATOR_TOKEN ?? "dev-operator-token-change-me";

async function main() {
  await mkdir(OUT, { recursive: true });
  const browser = await chromium.launch();
  const ctx = await browser.newContext();
  // Same cookie the login action sets: sha256 of the token.
  const hash = createHash("sha256").update(TOKEN).digest("hex");
  await ctx.addCookies([{ name: "audit_operator", value: hash, domain: "localhost", path: "/" }]);
  const page = await ctx.newPage();

  const shots: [string, string][] = [
    ["login", "/login"],
    ["audits", "/audits"],
    ["new", "/audits/new"],
  ];
  // Discover the first completed audit's sub-pages.
  await page.goto(`${BASE}/audits`, { waitUntil: "networkidle" });
  const links = await page.$$eval('a[href^="/audits/"]', (as) => as.map((a) => (a as HTMLAnchorElement).getAttribute("href")!));
  const first = links.find((l) => /^\/audits\/[0-9a-f-]{36}$/.test(l));
  if (first) {
    const id = first.slice("/audits/".length);
    shots.push(
      ["audit-detail", first],
      ["audit-findings", `/audits/${id}/findings`],
      ["audit-questions", `/audits/${id}/questions`],
      ["audit-financials", `/audits/${id}/financials`],
      ["audit-evidence", `/audits/${id}/evidence`],
      ["audit-present", `/present/${id}`],
      ["audit-share", `/audits/${id}/share`],
    );
  }

  for (const width of [1440, 390]) {
    for (const [name, path] of shots) {
      await page.setViewportSize({ width, height: width === 1440 ? 900 : 844 });
      await page.goto(`${BASE}${path}`, { waitUntil: "networkidle" });
      await page.screenshot({ path: `${OUT}/${name}-${width}.png`, fullPage: width === 390 });
      console.log(`${name}-${width} ${path}`);
    }
  }
  await browser.close();
}
void main().catch((e) => {
  console.error(e);
  process.exit(1);
});
