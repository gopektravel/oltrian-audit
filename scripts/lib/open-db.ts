/**
 * Opens the local audit database for one-off scripts.
 *
 * PGlite is single-process: a second process opening the same data directory
 * while the dev server holds it can leave the store unopenable ("could not
 * locate a valid checkpoint record"). This guard refuses to open the on-disk
 * database while the dev server for this workspace is running.
 * Use AUDIT_DB=memory (or stop the dev server) for read-only probes.
 */
import { readdirSync, readFileSync, readlinkSync } from "node:fs";
import { openDb as open } from "../../src/lib/db";

const DIR = ".data/pglite";

/** PIDs of node processes running a `next dev` whose working directory is this repo. */
function devServerPids(cwd: string): number[] {
  const pids: number[] = [];
  for (const entry of readdirSync("/proc")) {
    if (!/^\d+$/.test(entry)) continue;
    try {
      const cmd = readFileSync(`/proc/${entry}/cmdline`, "utf8").replace(/\0/g, " ");
      if (!/next dev/.test(cmd) || !/node/.test(cmd)) continue;
      if (readlinkSync(`/proc/${entry}/cwd`) === cwd) pids.push(Number(entry));
    } catch {
      // process vanished or is not ours
    }
  }
  return pids;
}

export async function openDbForScript(env: NodeJS.ProcessEnv = process.env) {
  const mode = env.AUDIT_DB ?? "pglite";
  const dir = env.AUDIT_PGLITE_DIR ?? DIR;
  const shared = mode === "pglite" && dir === DIR;
  if (shared) {
    const pids = devServerPids(process.cwd());
    if (pids.length) {
      throw new Error(
        `refusing to open ${dir}: the dev server is running (pid ${pids.join(", ")}). ` +
          `Stop it first (kill ${pids.join(" ")}), or run with AUDIT_DB=memory for a read-only probe.`,
      );
    }
  }
  return open(env);
}
