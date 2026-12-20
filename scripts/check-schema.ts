import { openDbForScript } from "./lib/open-db";
import { migrate } from "./lib/migrate";

async function main() {
  const db = await openDbForScript({ AUDIT_DB: "memory" } as unknown as NodeJS.ProcessEnv);
  const applied = await migrate(db);
  const tables = await db.many<{ table_name: string }>(
    "select table_name from information_schema.tables where table_schema='public' order by 1",
  );
  console.log(JSON.stringify({ applied, tables: tables.map((t) => t.table_name) }, null, 2));
  await db.close();
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
