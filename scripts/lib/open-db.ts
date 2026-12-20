/**
 * Opens the local audit database for one-off scripts.
 *
 * PGlite is single-process: a second process opening the same data directory
 * while the dev server (or the standalone coordinator) holds it can leave
 * the store unopenable ("could not locate a valid checkpoint record"). This
 * guard refuses to open the on-disk database while a Linux dev server or
 * coordinator is holding that same directory.
 * Use AUDIT_DB=memory (or stop the dev server) for read-only probes.
 * Detection is Linux best-effort: it reads the holder's exec-time
 * environment, so AUDIT_DB / AUDIT_PGLITE_DIR must be exported in the
 * holder's shell environment (not only in .env) for an exact match. On
 * non-Linux or without a readable /proc the guard detects nobody and
 * allows the open instead of failing every script.
 */
import { readdirSync, readFileSync, readlinkSync } from "node:fs";
import path from "node:path";
import { openDb as open } from "../../src/lib/db";

const DIR = ".data/pglite";

/** Directory a PGlite-mode process would open, or null for memory/postgres. */
export function pgliteDirFor(env: NodeJS.ProcessEnv, cwd: string = process.cwd()): string | null {
  const mode = env.AUDIT_DB ?? "pglite";
  if (mode !== "pglite") return null;
  return path.resolve(cwd, env.AUDIT_PGLITE_DIR ?? DIR);
}

function parseEnviron(raw: string): NodeJS.ProcessEnv {
  const env = {} as NodeJS.ProcessEnv;
  for (const pair of raw.split("\0")) {
    const eq = pair.indexOf("=");
    if (eq > 0) env[pair.slice(0, eq)] = pair.slice(eq + 1);
  }
  return env;
}

/**
 * Linux dev server (or coordinator) processes and the on-disk PGlite
 * directory each holds. `procRoot` is injectable so the unavailable-/proc
 * path is testable; production always uses /proc.
 */
export function devServerDirs(procRoot = "/proc"): { pid: number; dir: string }[] {
  const servers: { pid: number; dir: string }[] = [];
  // /proc is Linux-only: on macOS/Windows or in a container without a
  // readable /proc the guard simply cannot detect anyone, so it must not
  // throw and block every script. Treat detection as best-effort there.
  let entries: string[];
  try {
    entries = readdirSync(procRoot);
  } catch {
    return servers;
  }
  for (const entry of entries) {
    if (!/^\d+$/.test(entry)) continue;
    try {
      const cmd = readFileSync(`${procRoot}/${entry}/cmdline`, "utf8").replace(/\0/g, " ");
      const isDevServer = /next dev/.test(cmd) && /node/.test(cmd);
      // The standalone coordinator holds the same on-disk PGlite dir. It is
      // started from src/coordinator/worker.ts (npm run coordinator).
      const isCoordinator = /src\/coordinator\/(worker|index)\.ts/.test(cmd);
      if ((!isDevServer && !isCoordinator) || !/node/.test(cmd)) continue;
      const cwd = readlinkSync(`${procRoot}/${entry}/cwd`);
      const env = parseEnviron(readFileSync(`${procRoot}/${entry}/environ`, "utf8"));
      const dir = pgliteDirFor(env, cwd);
      if (dir) servers.push({ pid: Number(entry), dir });
    } catch {
      // process vanished, is not ours, or /proc is not Linux-compatible
    }
  }
  return servers;
}

/** PIDs of dev servers holding the same PGlite directory the script is about to open. */
export function blockingDevServerPids(
  env: NodeJS.ProcessEnv = process.env,
  cwd: string = process.cwd(),
  procRoot = "/proc",
): number[] {
  const target = pgliteDirFor(env, cwd);
  if (!target) return [];
  return devServerDirs(procRoot)
    .filter((s) => s.dir === target)
    .map((s) => s.pid);
}

export async function openDbForScript(env: NodeJS.ProcessEnv = process.env) {
  const pids = blockingDevServerPids(env);
  if (pids.length) {
    const dir = env.AUDIT_PGLITE_DIR ?? DIR;
    throw new Error(
      `refusing to open ${dir}: the dev server is running (pid ${pids.join(", ")}). ` +
        `Stop it first (kill ${pids.join(" ")}), or run with AUDIT_DB=memory for a read-only probe.`,
    );
  }
  return open(env);
}
