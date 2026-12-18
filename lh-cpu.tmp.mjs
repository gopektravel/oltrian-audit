import lighthouse from "lighthouse";
import { launch } from "chrome-launcher";
const url = process.argv[2] || "https://oltrian.com/";
const chrome = await launch({ chromePath: process.env.CHROME_PATH, chromeFlags: ["--headless=new", "--no-sandbox", "--disable-dev-shm-usage", "--disable-gpu"] });
try {
  const { lhr } = await lighthouse(url, {
    port: chrome.port, output: "json", logLevel: "error",
    onlyCategories: ["performance"], formFactor: "mobile",
    throttlingMethod: "provided",   // no simulated CPU throttle: measure real cost
  });
  console.log("TBT", lhr.audits["total-blocking-time"].displayValue, "| LCP", lhr.audits["largest-contentful-paint"].displayValue);
  const mt = lhr.audits["mainthread-work-breakdown"].details?.items || [];
  for (const i of mt) console.log("main", i.groupLabel, Math.round(i.duration));
  const cov = lhr.audits["unused-css-rules"].details?.items || [];
  for (const i of cov.slice(0, 12)) console.log("unused", i.url ? i.url.slice(0, 90) : "", "wasted", Math.round((i.wastedBytes || 0) / 1024), "KiB");
  const rcs = lhr.audits["render-blocking-resources"]?.details?.items || [];
  for (const i of rcs) console.log("render-blocking", i.url?.slice(0, 90), Math.round(i.wastedMs || 0), "ms");
  const longTasks = lhr.audits["long-tasks"]?.details?.items || [];
  for (const i of longTasks.slice(0, 10)) console.log("longtask", i.url?.slice(0, 80), Math.round(i.duration), "ms @", Math.round(i.startTime));
} finally { await chrome.kill(); }
