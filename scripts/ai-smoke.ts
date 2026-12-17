import { z } from "zod";
import { createAiProvider, completeStructured } from "../src/ai/provider";

async function main() {
  const provider = createAiProvider();
  console.log("provider:", provider.name);
  const schema = z.object({ verdict: z.enum(["good", "bad"]), reason: z.string() });
  const { data, usage } = await completeStructured(
    provider,
    {
      messages: [
        { role: "system", content: "You are a strict reviewer. Always answer with JSON only." },
        { role: "user", content: 'Is a website with no HTTPS "good" or "bad"? Answer as {"verdict":"good|bad","reason":"..."}' },
      ],
      stage: "smoke",
    },
    { schema },
  );
  console.log("data:", JSON.stringify(data));
  console.log("usage:", JSON.stringify(usage));
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
