import { runLighthouse } from "../src/research/collectors/lighthouse";

async function main() {
  const url = process.argv[2] ?? "https://oltrian.com";
  const preset = process.argv[3] === "desktop" ? "desktop" : "mobile";
  const t0 = Date.now();
  const r = await runLighthouse(url, { preset });
  console.log(JSON.stringify({ ...r, elapsedMs: Date.now() - t0 }, null, 1));
}

void main();
