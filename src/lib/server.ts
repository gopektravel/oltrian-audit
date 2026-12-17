/**
 * Server-side singletons. The Next app and the coordinator share one database.
 * In OLTRIAN production this is Supabase (service role, server only); locally it
 * is embedded PGlite.
 *
 * The promise is stored on globalThis because Next in development compiles the
 * instrumentation hook and the app routes as separate bundles: without this,
 * two PGlite instances would open the same data directory in one process.
 */

import { openDb } from "./db";
import type { Db } from "./db/driver";
import { AuditRepository } from "./db/repository";

const g = globalThis as typeof globalThis & { __auditDbPromise?: Promise<Db> };

export function getDb(): Promise<Db> {
  g.__auditDbPromise ??= openDb(
    // Serverless deployments (Vercel) cannot use embedded PGlite: connect to Supabase.
    process.env.VERCEL && process.env.DATABASE_URL ? ({ ...process.env, AUDIT_DB: "postgres" } as NodeJS.ProcessEnv) : process.env,
  );
  return g.__auditDbPromise;
}

export async function getRepo(): Promise<AuditRepository> {
  return new AuditRepository(await getDb());
}
