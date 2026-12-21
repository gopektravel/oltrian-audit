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
  // PGlite (WASM) must be closed cleanly: killing the server mid-write can
  // leave the store unopenable ("could not locate a valid checkpoint record").
  // On a stop request: claim nothing new, let the running job finish, close the
  // database, then exit. A second signal exits immediately.
  let shuttingDown = false;
  // Registered dynamically: the edge-runtime analyzer rejects process.exit statically.
  const exit = (process as unknown as { exit?: (code: number) => void }).exit;
  const shutdown = async (signal: string) => {
    if (shuttingDown) exit?.call(process, 1);
    shuttingDown = true;
    console.log(`[dev-coordinator] ${signal}: finishing the running job, then closing the database`);
    coordinator.stop();
    const deadline = Date.now() + 10 * 60_000;
    while (coordinator.activeJobs > 0 && Date.now() < deadline) await new Promise((r) => setTimeout(r, 500));
    try {
      await db.close();
      console.log("[dev-coordinator] database closed cleanly");
    } catch (e) {
      console.error(`[dev-coordinator] database close failed: ${(e as Error).message}`);
    }
    exit?.call(process, 0);
  };
  // Registered dynamically: the edge-runtime analyzer rejects process.on
  // statically, even inside this Node-only branch.
  const register = (process as unknown as { on?: (event: string, fn: () => void) => void }).on;
  if (register) {
    register.call(process, "SIGINT", () => void shutdown("SIGINT"));
    register.call(process, "SIGTERM", () => void shutdown("SIGTERM"));
  }
  console.log("[dev-coordinator] started inside the dev server process");
}
