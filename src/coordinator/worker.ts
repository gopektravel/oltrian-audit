/**
 * Coordinator worker: claims queued jobs, runs the pipeline, handles retries and
 * graceful shutdown. One persistent service; each audit runs in its own context.
 *
 * Usage: npm run coordinator
 * Env:   AUDIT_DB, COORDINATOR_POLL_MS, COORDINATOR_MAX_CONCURRENCY, COORDINATOR_LOCK_TTL_MIN
 */

import { hostname } from "node:os";
import { mkdir } from "node:fs/promises";
import path from "node:path";
import { openDb } from "../lib/db";
import type { Db } from "../lib/db/driver";
import { AuditRepository } from "../lib/db/repository";
import { createAiProvider } from "../ai/provider";
import type { AiProvider } from "../ai/provider";
import { runPipeline, type PipelineContext } from "./pipeline";

export interface CoordinatorOptions {
  db: Db;
  ai?: AiProvider;
  workerId?: string;
  pollMs?: number;
  maxConcurrency?: number;
  lockTtlMin?: number;
  artifactsDir?: string;
  log?: (msg: string) => void;
  /** Stop claiming new jobs (used by tests and graceful shutdown). */
  shouldStop?: () => boolean;
}

export class Coordinator {
  private readonly repo: AuditRepository;
  private readonly ai: AiProvider;
  private readonly workerId: string;
  private readonly pollMs: number;
  private readonly maxConcurrency: number;
  private readonly lockTtlMin: number;
  private readonly artifactsDir: string;
  private readonly log: (msg: string) => void;
  private readonly shouldStop: () => boolean;
  private running = 0;
  private stopping = false;

  constructor(opts: CoordinatorOptions) {
    this.repo = new AuditRepository(opts.db);
    this.ai = opts.ai ?? createAiProvider();
    this.workerId = opts.workerId ?? `${hostname()}-${process.pid}`;
    this.pollMs = opts.pollMs ?? Number(process.env.COORDINATOR_POLL_MS ?? 5000);
    this.maxConcurrency = opts.maxConcurrency ?? Number(process.env.COORDINATOR_MAX_CONCURRENCY ?? 1);
    this.lockTtlMin = opts.lockTtlMin ?? Number(process.env.COORDINATOR_LOCK_TTL_MIN ?? 30);
    this.artifactsDir = opts.artifactsDir ?? process.env.ARTIFACTS_DIR ?? "artifacts";
    this.log = opts.log ?? console.log;
    this.shouldStop = opts.shouldStop ?? (() => false);
  }

  /** Process at most `max` jobs, then return. Used by tests and `--once`. */
  async runOnce(max = 1): Promise<{ processed: number; results: { auditId: string; ok: boolean; error?: string; stopReason?: string }[] }> {
    const results: { auditId: string; ok: boolean; error?: string; stopReason?: string }[] = [];
    for (let i = 0; i < max; i++) {
      const job = await this.repo.claimJob(this.workerId, this.lockTtlMin);
      if (!job) break;
      const audit = await this.repo.getAudit(job.audit_id);
      if (!audit) {
        await this.repo.finishJob(job.id, "failed", "audit missing");
        continue;
      }
      try {
        const out = await this.processJob(job, audit);
        results.push({ auditId: audit.id, ok: true, stopReason: out?.stopReason });
      } catch (e) {
        results.push({ auditId: audit.id, ok: false, error: (e as Error).message });
      }
    }
    return { processed: results.length, results };
  }

  private async processJob(job: Parameters<AuditRepository["finishJob"]>[0] extends never ? never : Awaited<ReturnType<AuditRepository["claimJob"]>>, audit: NonNullable<Awaited<ReturnType<AuditRepository["getAudit"]>>>) {
    if (!job) return;
    await mkdir(path.join(this.artifactsDir, audit.id), { recursive: true });
    const ctx: PipelineContext = {
      repo: this.repo,
      ai: this.ai,
      audit,
      job,
      log: (m) => this.log(`[${audit.id.slice(0, 8)}] ${m}`),
      artifactsDir: path.join(this.artifactsDir, audit.id),
    };
    try {
      const result = await runPipeline(ctx);
      if (result.stopReason === "awaiting_answers") {
        // Not a failure: release the job so it can resume once answers exist.
        await this.repo.finishJob(job.id, "succeeded");
        this.log(`[${audit.id.slice(0, 8)}] paused: awaiting answers`);
        return result;
      }
      await this.repo.finishJob(job.id, "succeeded");
      return result;
    } catch (e) {
      const msg = (e as Error).message;
      const jobNow = await this.repo.getJob(job.id);
      if (jobNow && jobNow.attempts < jobNow.max_attempts) {
        await this.repo.retryJob(job.id, 30 * jobNow.attempts);
        await this.repo.setStatus(audit.id, "queued");
        this.log(`[${audit.id.slice(0, 8)}] retry scheduled: ${msg}`);
      } else {
        await this.repo.finishJob(job.id, "failed", msg);
        await this.repo.setStatus(audit.id, "failed");
        this.log(`[${audit.id.slice(0, 8)}] failed: ${msg}`);
      }
      throw e;
    }
  }

  /** Long-running loop with graceful shutdown and bounded concurrency. */
  async start(): Promise<void> {
    this.log(`coordinator ${this.workerId} started (poll ${this.pollMs}ms, max ${this.maxConcurrency})`);
    let consecutiveErrors = 0;
    while (!this.stopping) {
      if (this.shouldStop()) break;
      try {
        if (this.running < this.maxConcurrency) {
          const job = await this.repo.claimJob(this.workerId, this.lockTtlMin);
          consecutiveErrors = 0;
          if (job) {
            this.log(`claimed job ${job.id.slice(0, 8)} for audit ${job.audit_id.slice(0, 8)}`);
            this.running++;
            void this.runJobDetached(job).finally(() => this.running--);
            continue;
          }
        }
      } catch (e) {
        consecutiveErrors++;
        // Back off on repeated errors instead of spinning.
        this.log(`poll error (${consecutiveErrors}): ${(e as Error).message}`);
        if (consecutiveErrors >= 6) this.log("too many consecutive errors; waiting 60s");
        await new Promise((r) => setTimeout(r, consecutiveErrors >= 6 ? 60_000 : this.pollMs * consecutiveErrors));
        continue;
      }
      await new Promise((r) => setTimeout(r, this.pollMs));
    }
  }

  private async runJobDetached(job: NonNullable<Awaited<ReturnType<AuditRepository["claimJob"]>>>) {
    const audit = await this.repo.getAudit(job.audit_id);
    if (!audit) {
      await this.repo.finishJob(job.id, "failed", "audit missing");
      return;
    }
    try {
      await this.processJob(job, audit);
    } catch {
      // already logged and recorded
    }
  }

  stop(): void {
    this.stopping = true;
  }

  /** Number of jobs still executing in this process. */
  get activeJobs(): number {
    return this.running;
  }
}

// ---------------------------------------------------------------- CLI entry

async function main() {
  const db = await openDb();
  const coord = new Coordinator({ db });
  // A signal can arrive more than once (or after the loop already closed the
  // store): close exactly once, and never let a double close crash shutdown.
  let closing: Promise<void> | null = null;
  const shutdown = () => {
    coord.stop();
    closing ??= db.close().catch(() => undefined);
  };
  process.on("SIGINT", shutdown);
  process.on("SIGTERM", shutdown);
  await coord.start();
}

if (process.argv[1] && import.meta.url.endsWith(path.basename(process.argv[1]))) {
  main().catch((e) => {
    console.error(e);
    process.exit(1);
  });
}
