import { openDb } from "../src/lib/db";
async function main() {
  const db = await openDb();
  const r = await db.one("select 1 as ok");
  console.log("opened:", r);
  await db.close();
}
void main().catch((e) => { console.error("OPEN FAILED:", e.message); process.exit(1); });
