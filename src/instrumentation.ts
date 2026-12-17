/**
 * Runs once per server process.
 * In local development only, AUDIT_DEV_COORDINATOR=true starts the audit
 * coordinator inside the web server process so both share the embedded PGlite
 * database (PGlite is single-process). In production the coordinator runs as
 * its own service against real Postgres, and this hook does nothing.
 */
export async function register(): Promise<void> {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;
  if (process.env.NODE_ENV !== "development" || process.env.AUDIT_DEV_COORDINATOR !== "true") return;
  const g = globalThis as typeof globalThis & { __auditDevCoordinator?: boolean };
  if (g.__auditDevCoordinator) return;
  g.__auditDevCoordinator = true;
  const { getDb } = await import("./lib/server");
  const { Coordinator } = await import("./coordinator/worker");
  const db = await getDb();
  const coordinator = new Coordinator({ db, log: (m) => console.log(`[dev-coordinator] ${m}`) });
  void coordinator.start();
  console.log("[dev-coordinator] started inside the dev server process");
}
