import lighthouse from "lighthouse";
import { launch } from "chrome-launcher";
const chrome = await launch({ chromePath: process.env.CHROME_PATH, chromeFlags: ["--headless=new", "--no-sandbox", "--disable-dev-shm-usage", "--disable-gpu"] });
try {
  const { lhr } = await lighthouse("https://oltrian.com/", { port: chrome.port, output: "json", logLevel: "error", onlyCategories: ["performance"], formFactor: "mobile", throttlingMethod: "provided" });
  for (const id of ["long-tasks", "forced-reflow-insight", "dom-size-insight", "dom-size", "layout-shifts", "non-composited-animations", "animation-insight"]) {
    const a = lhr.audits[id];
    if (!a) continue;
    console.log("\n==", id, "|", a.title, "|", a.displayValue || "");
    for (const it of (a.details?.items || []).slice(0, 12)) console.log("  ", JSON.stringify(it).slice(0, 320));
  }
} finally { await chrome.kill(); }
