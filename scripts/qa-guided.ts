/**
 * Interactive QA for the guided presentation: clicks through every slide with
 * Next, checks Previous/Next disabled states at the ends, exercises keyboard
 * navigation (ArrowRight/Home/End) and records console errors per slide.
 *
 * Usage: npx tsx scripts/qa-guided.ts <auditId> [baseUrl]
 * Requires the app to be running and AUDIT_OPERATOR_TOKEN to match it.
 */
import { chromium } from "playwright";
import { createHash } from "node:crypto";

const id = process.argv[2];
const base = process.argv[3] ?? "http://localhost:3301";
const token = process.env.AUDIT_OPERATOR_TOKEN ?? "dev-operator-token-change-me";

async function main() {
  if (!id) throw new Error("usage: qa-guided.ts <auditId> [baseUrl]");
  const browser = await chromium.launch({ headless: true, args: ["--no-sandbox", "--disable-dev-shm-usage"] });
  const context = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  await context.addCookies([{ name: "audit_operator", value: createHash("sha256").update(token).digest("hex"), domain: "localhost", path: "/" }]);
  const page = await context.newPage();
  const errors: string[] = [];
  page.on("console", (m) => { if (m.type() === "error") errors.push(m.text().slice(0, 200)); });
  page.on("pageerror", (e) => errors.push(String(e).slice(0, 200)));

  const res = await page.goto(`${base}/present/${id}?mode=guided`, { waitUntil: "networkidle", timeout: 60_000 });
  console.log("open:", res?.status());

  const counter = async () => (await page.locator("span.tabular-nums").first().textContent())?.trim() ?? "";
  const prev = page.getByRole("button", { name: /Previous/ });
  const next = page.getByRole("button", { name: /^Next/ });

  const first = await counter();
  const prevDisabledAtStart = await prev.isDisabled();
  const seen: string[] = [];
  let clicks = 0;
  for (;;) {
    const c = await counter();
    const h1 = (await page.locator("h1").first().textContent())?.trim().slice(0, 70) ?? "";
    seen.push(`${c} ${h1}`);
    if (await next.isDisabled()) break;
    await next.click();
    await page.waitForTimeout(120);
    clicks++;
    if (clicks > 40) throw new Error("Next never became disabled: slide count runaway");
  }
  const last = await counter();
  const nextDisabledAtEnd = await next.isDisabled();
  const total = Number((last.split("/")[1] ?? "0").trim());

  // Keyboard: End -> last, Home -> first, ArrowRight -> second.
  await page.keyboard.press("End");
  await page.waitForTimeout(80);
  const afterEnd = await counter();
  await page.keyboard.press("Home");
  await page.waitForTimeout(80);
  const afterHome = await counter();
  await page.keyboard.press("ArrowRight");
  await page.waitForTimeout(80);
  const afterRight = await counter();

  console.log("first slide:", first, "| prev disabled at start:", prevDisabledAtStart);
  console.log("last slide:", last, "| next disabled at end:", nextDisabledAtEnd);
  console.log("keyboard End ->", afterEnd, "| Home ->", afterHome, "| ArrowRight ->", afterRight);
  for (const s of seen) console.log("  ", s);
  console.log("console errors:", errors.length, errors.slice(0, 5));

  const distinct = new Set(seen.map((s) => s.split(" ")[0])).size;
  const ok =
    res?.status() === 200 &&
    prevDisabledAtStart &&
    nextDisabledAtEnd &&
    distinct === total &&
    clicks === total - 1 &&
    afterEnd.startsWith(String(total).padStart(2, "0")) &&
    afterHome.startsWith("01") &&
    afterRight.startsWith("02") &&
    errors.length === 0;
  console.log(ok ? "GUIDED QA PASS" : "GUIDED QA FAIL");
  await browser.close();
  if (!ok) process.exit(1);
}
main().catch((e) => { console.error(e); process.exit(1); });
