import { openDbForScript } from "./lib/open-db";
import { migrate } from "./lib/migrate";

async function main() {
  const db = await openDbForScript();
  const applied = await migrate(db);
  console.log(applied.length ? `Applied: ${applied.join(", ")}` : "Database already up to date.");
  await db.close();
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
