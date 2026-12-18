/** End-to-end: create audits through the real form (Playwright), incl. the Maps-link-only path. */
import { chromium } from "playwright";
import { createHash } from "node:crypto";

const BASE = "http://localhost:3300";
const hash = createHash("sha256").update("dev-operator-token-change-me").digest("hex");

async function main() {
  const browser = await chromium.launch();
  const ctx = await browser.newContext();
  await ctx.addCookies([{ name: "audit_operator", value: hash, domain: "localhost", path: "/" }]);
  const page = await ctx.newPage();
  const created: string[] = [];

  const create = async (fill: Record<string, string>, label: string) => {
    await page.goto(`${BASE}/audits/new`, { waitUntil: "networkidle" });
    for (const [name, value] of Object.entries(fill)) await page.fill(`input[name="${name}"]`, value);
    await page.check('input[name="startResearch"]');
    await page.click('button[type="submit"]');
    await page.waitForURL(/\/audits\/[0-9a-f-]{36}/, { timeout: 60_000 });
    const id = page.url().split("/audits/")[1];
    created.push(id);
    console.log(`${label}: ${id}`);
  };

  await create({ businessName: "Oltrian", websiteUrl: "https://oltrian.com", location: "Ghent", country: "Belgium" }, "website audit");
  await create({ mapsUrl: "https://www.google.com/maps/place/Bakkerij+Van+Damme/@51.2049,3.2247,17z" }, "maps-link-only audit");
  await browser.close();
  console.log("created:", created.join(" "));
}
void main().catch((e) => {
  console.error(e);
  process.exit(1);
});
