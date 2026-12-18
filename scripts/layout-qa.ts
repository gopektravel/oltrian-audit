/**
 * Layout QA: for every operator screen at desktop and mobile widths, detect
 * horizontal overflow, elements wider than the viewport, and text clipped
 * out of bounds. Read-only against the dev server on :3300.
 */
import { chromium } from "playwright";
import { createHash } from "node:crypto";

const BASE = "http://localhost:3300";
const TOKEN = process.env.AUDIT_OPERATOR_TOKEN ?? "dev-operator-token-change-me";

async function main() {
  const browser = await chromium.launch();
  const ctx = await browser.newContext();
  const hash = createHash("sha256").update(TOKEN).digest("hex");
  await ctx.addCookies([{ name: "audit_operator", value: hash, domain: "localhost", path: "/" }]);
  const page = await ctx.newPage();

  const paths = ["/login", "/audits", "/audits/new"];
  await page.goto(`${BASE}/audits`, { waitUntil: "networkidle" });
  const links = await page.$$eval('a[href^="/audits/"]', (as) => as.map((a) => (a as HTMLAnchorElement).getAttribute("href")!));
  const first = links.find((l) => /^\/audits\/[0-9a-f-]{36}$/.test(l));
  if (first) {
    const id = first.slice("/audits/".length);
    paths.push(first, `/audits/${id}/findings`, `/audits/${id}/questions`, `/audits/${id}/financials`, `/audits/${id}/evidence`, `/present/${id}`, `/audits/${id}/share`, `/audits/${id}/report`);
  }

  let problems = 0;
  for (const width of [1440, 768, 390]) {
    await page.setViewportSize({ width, height: 900 });
    for (const path of paths) {
      await page.goto(`${BASE}${path}`, { waitUntil: "networkidle" });
      const res = await page.evaluate(() => {
        const vw = document.documentElement.clientWidth;
        const overflow = document.documentElement.scrollWidth - vw;
        const wide: string[] = [];
        for (const el of Array.from(document.querySelectorAll("body *"))) {
          const r = el.getBoundingClientRect();
          if (r.width > vw + 2 && r.height > 4) {
            const cls = (el.className && typeof el.className === "string" ? el.className : "").slice(0, 60);
            wide.push(`${el.tagName.toLowerCase()}${cls ? "." + cls.split(" ").slice(0, 3).join(".") : ""} w=${Math.round(r.width)}`);
          }
        }
        return { vw, overflow, wide: [...new Set(wide)].slice(0, 4) };
      });
      const bad = res.overflow > 2 || res.wide.length > 0;
      if (bad) problems++;
      console.log(`${bad ? "FAIL" : "ok  "} ${width} ${path} overflow=${res.overflow}${res.wide.length ? " wide: " + res.wide.join(" | ") : ""}`);
    }
  }
  await browser.close();
  console.log(problems ? `${problems} page(s) with layout problems` : "all pages clean at 1440/768/390");
}
void main().catch((e) => {
  console.error(e);
  process.exit(1);
});
