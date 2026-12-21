import { afterEach, describe, expect, it } from "vitest";
import { spawn, type ChildProcess } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { blockingDevServerPids, devServerDirs, openDbForScript } from "../scripts/lib/open-db";

const children: ChildProcess[] = [];
const tempDirs: string[] = [];

function tempDir(): string {
  // os.tmpdir() only: /tmp/opencode is pruned by cleanup processes on this
  // host, and a temp dir vanishing mid-test makes the spawned process's cwd
  // unreadable in /proc, which looks like a detection failure.
  const dir = mkdtempSync(path.join(tmpdir(), "audit-db-guard-"));
  tempDirs.push(dir);
  return dir;
}

function envWith(overrides: Record<string, string | undefined>): NodeJS.ProcessEnv {
  const env: NodeJS.ProcessEnv = { ...process.env };
  delete env.AUDIT_DB;
  delete env.AUDIT_PGLITE_DIR;
  for (const [key, value] of Object.entries(overrides)) {
    if (value === undefined) delete env[key];
    else env[key] = value;
  }
  return env;
}

/** Spawn a harmless process that looks like a Linux `next dev` to the /proc scanner. */
async function fakeDevServer(cwd: string, env: NodeJS.ProcessEnv, args: string[] = ["next", "dev"]): Promise<number> {
  const child = spawn(process.execPath, ["-e", "setInterval(() => {}, 1000)", ...args], {
    cwd,
    env,
    stdio: "ignore",
  });
  children.push(child);
  const pid = child.pid;
  if (!pid) throw new Error("failed to spawn fake dev server");
  // 2 s was not enough on a fully loaded machine (25 parallel workers):
  // the child may not be scheduled before the window elapses.
  for (let i = 0; i < 500; i++) {
    try {
      const cmd = readFileSync(`/proc/${pid}/cmdline`, "utf8");
      const cwdMatches = existsSync(`/proc/${pid}/environ`);
      const looksLikeHolder = args.includes("dev") || /src\/coordinator\/(worker|index)\.ts/.test(cmd);
      if (looksLikeHolder && cwdMatches) return pid;
    } catch {
      // process still starting
    }
    await new Promise((resolve) => setTimeout(resolve, 20));
  }
  throw new Error(`fake dev server ${pid} was not detected`);
}

afterEach(async () => {
  for (const child of children.splice(0)) {
    if (child.exitCode === null && child.signalCode === null) {
      child.kill("SIGKILL");
      await new Promise<void>((resolve) => child.once("exit", () => resolve()));
    }
  }
  for (const dir of tempDirs.splice(0)) rmSync(dir, { recursive: true, force: true });
});

describe.skipIf(process.platform !== "linux")("script DB guard", () => {
  it("matches relative dev-server paths against absolute script paths", async () => {
    const serverCwd = tempDir();
    const pid = await fakeDevServer(
      serverCwd,
      envWith({ AUDIT_DB: "pglite", AUDIT_PGLITE_DIR: "data/pglite" }),
    );
    const shared = path.join(serverCwd, "data", "pglite");

    expect(blockingDevServerPids(envWith({ AUDIT_PGLITE_DIR: shared }), tempDir())).toEqual([pid]);
    await expect(
      openDbForScript(envWith({ AUDIT_PGLITE_DIR: shared })),
    ).rejects.toThrow(/refusing to open/);
  });

  it("matches absolute dev-server paths against relative script paths", async () => {
    const serverCwd = tempDir();
    const shared = path.join(serverCwd, "data", "pglite");
    const pid = await fakeDevServer(
      serverCwd,
      envWith({ AUDIT_DB: "pglite", AUDIT_PGLITE_DIR: shared }),
    );

    expect(blockingDevServerPids(envWith({ AUDIT_PGLITE_DIR: "data/pglite" }), serverCwd)).toEqual([
      pid,
    ]);
  });

  it("matches the default .data/pglite directory by resolved path", async () => {
    const serverCwd = tempDir();
    const pid = await fakeDevServer(serverCwd, envWith({ AUDIT_DB: "pglite" }));
    const shared = path.join(serverCwd, ".data", "pglite");

    expect(blockingDevServerPids(envWith({ AUDIT_PGLITE_DIR: shared }), tempDir())).toEqual([pid]);
  });

  it("allows an independent isolated PGlite directory", async () => {
    const serverCwd = tempDir();
    const otherDb = tempDir();
    await fakeDevServer(
      serverCwd,
      envWith({ AUDIT_DB: "pglite", AUDIT_PGLITE_DIR: path.join(serverCwd, "db") }),
    );

    expect(
      blockingDevServerPids(
        envWith({ AUDIT_PGLITE_DIR: path.join(serverCwd, "db-other") }),
        otherDb,
      ),
    ).toEqual([]);
  });

  it("ignores memory and postgres scripts and dev servers", async () => {
    const serverCwd = tempDir();
    const shared = path.join(serverCwd, "db");
    await fakeDevServer(
      serverCwd,
      envWith({ AUDIT_DB: "pglite", AUDIT_PGLITE_DIR: shared }),
    );

    expect(blockingDevServerPids(envWith({ AUDIT_DB: "memory", AUDIT_PGLITE_DIR: shared }), serverCwd)).toEqual([]);
    expect(blockingDevServerPids(envWith({ AUDIT_DB: "postgres", AUDIT_PGLITE_DIR: shared }), serverCwd)).toEqual([]);

    const pgCwd = tempDir();
    const pgShared = path.join(pgCwd, "db");
    const memoryCwd = tempDir();
    const memoryShared = path.join(memoryCwd, "db");
    await fakeDevServer(pgCwd, envWith({ AUDIT_DB: "postgres", AUDIT_PGLITE_DIR: pgShared }));
    await fakeDevServer(memoryCwd, envWith({ AUDIT_DB: "memory", AUDIT_PGLITE_DIR: memoryShared }));

    expect(blockingDevServerPids(envWith({ AUDIT_PGLITE_DIR: pgShared }), pgCwd)).toEqual([]);
    expect(blockingDevServerPids(envWith({ AUDIT_PGLITE_DIR: memoryShared }), memoryCwd)).toEqual([]);
  });

  it("also blocks on a standalone coordinator holding the same directory", async () => {
    const serverCwd = tempDir();
    const shared = path.join(serverCwd, "db");
    // The real entry point is src/coordinator/worker.ts (npm run coordinator).
    const pid = await fakeDevServer(
      serverCwd,
      envWith({ AUDIT_DB: "pglite", AUDIT_PGLITE_DIR: shared }),
      ["src/coordinator/worker.ts"],
    );

    expect(blockingDevServerPids(envWith({ AUDIT_PGLITE_DIR: shared }), serverCwd)).toEqual([pid]);
  });

  it("degrades gracefully when /proc is unavailable", () => {
    // Simulate a platform/container without /proc by pointing the scanner
    // at a directory that does not exist: it must return nobody instead of
    // throwing, so scripts still work outside Linux.
    const missing = path.join(tempDir(), "no-proc-here");
    expect(devServerDirs(missing)).toEqual([]);
    expect(blockingDevServerPids(envWith({ AUDIT_PGLITE_DIR: "data/pglite" }), tempDir(), missing)).toEqual([]);
  });
});
