import { crawlWebsite } from "../src/research/collectors/crawler";

async function main() {
  const target = process.argv[2] ?? "https://oltrian.com";
  const maxPages = Number(process.argv[3] ?? 4);
  const render = process.argv[4] !== "static";
  const t0 = Date.now();
  const res = await crawlWebsite(target, {
    maxPages,
    render,
    concurrency: 2,
    timeoutMs: 20000,
    log: (m) => console.log("[crawl]", m),
  });
  const summary = {
    startUrl: res.startUrl,
    reachable: res.reachable,
    robots: { found: res.robots.found, disallows: res.robots.disallows.slice(0, 5), aiCrawlerRules: res.robots.aiCrawlerRules },
    sitemap: res.sitemap,
    pages: res.pages.map((p) => ({
      url: p.url,
      status: p.status,
      loadMs: p.loadMs,
      rendered: p.rendered,
      title: p.extracted.title,
      h1: p.extracted.h1,
      tech: p.extracted.technologies.map((t) => t.name),
      words: p.extracted.wordCount,
    })),
    errors: res.errors,
    elapsedMs: res.elapsedMs,
    totalMs: Date.now() - t0,
  };
  console.log(JSON.stringify(summary, null, 2));
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
