import type { Db } from "./driver";
import { SqlDb } from "./driver";

/**
 * Open the database described by the environment.
 *
 *  AUDIT_DB=memory            -> fresh in-memory PGlite (tests)
 *  AUDIT_DB=pglite            -> data at AUDIT_PGLITE_DIR (local dev)
 *  AUDIT_DB=postgres          -> DATABASE_URL (Supabase / production)
 */
export async function openDb(env: NodeJS.ProcessEnv = process.env): Promise<Db> {
  const mode = env.AUDIT_DB ?? "pglite";

  if (mode === "memory") {
    const { PGlite } = await import("@electric-sql/pglite");
    return new SqlDb("pglite", new PGlite());
  }

  if (mode === "pglite") {
    const { PGlite } = await import("@electric-sql/pglite");
    const dir = env.AUDIT_PGLITE_DIR ?? ".data/pglite";
    return new SqlDb("pglite", new PGlite(dir));
  }

  if (mode === "postgres") {
    const url = env.DATABASE_URL;
    if (!url) throw new Error("AUDIT_DB=postgres requires DATABASE_URL");
    const postgres = (await import("postgres")).default;
    const client = postgres(url, { max: Number(env.DATABASE_POOL_MAX ?? 5), prepare: false });
    return new SqlDb("postgres", {
      query: async (sql: string, params: unknown[] = []) => {
        const rows = await client.unsafe(sql, params as never[]);
        return { rows: rows as unknown as unknown[] };
      },
      // Simple protocol allows multiple statements when no parameters are used.
      exec: async (sql: string) => {
        await client.unsafe(sql);
      },
      begin: async <T>(fn: (tx: { query(sql: string, params?: unknown[]): Promise<{ rows: unknown[] }> }) => Promise<T>) =>
        client.begin(async (tx) =>
          fn({
            query: async (sql: string, params: unknown[] = []) => {
              const rows = await tx.unsafe(sql, params as never[]);
              return { rows: rows as unknown as unknown[] };
            },
          }),
        ) as Promise<T>,
      close: async () => {
        await client.end({ timeout: 5 });
      },
    });
  }

  throw new Error(`Unknown AUDIT_DB mode: ${mode}`);
}
