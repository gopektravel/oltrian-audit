/**
 * Typed repository layer over the audit_* schema.
 * All SQL lives here; everything above speaks domain objects.
 */

import type { Db } from "./driver";
import type { BusinessIntelligence, SpecialistAssessment, SpecialistId } from "../../domain/types";
import type { EvidenceRecord } from "../../research/evidence";
import { dedupeEvidence } from "../../research/evidence";

export type AuditStatus =
  | "draft"
  | "queued"
  | "researching"
  | "awaiting_answers"
  | "analyzing"
  | "reviewing"
  | "ready"
  | "shared"
  | "failed"
  | "archived";

export interface AuditRecord {
  id: string;
  business_name: string;
  website_url: string | null;
  maps_url: string | null;
  source: string;
  scout_prospect_id: string | null;
  location: string | null;
  country: string | null;
  language: string;
  currency: string;
  industry: string | null;
  business_model: string | null;
  status: AuditStatus;
  created_by: string;
  created_at: string;
  updated_at: string;
  version: number;
  metadata: Record<string, unknown>;
  /** Earlier audit of the same business (re-audit lineage). */
  previous_audit_id?: string | null;
}

export interface AuditListRow extends AuditRecord {
  coverage: number | null;
  job_status: string | null;
  stage: string | null;
}

export interface NewAudit {
  businessName: string;
  websiteUrl?: string | null;
  mapsUrl?: string | null;
  source?: string;
  scoutProspectId?: string | null;
  location?: string | null;
  country?: string | null;
  language?: string;
  currency?: string;
  industry?: string | null;
  previousAuditId?: string | null;
  businessModel?: string | null;
  metadata?: Record<string, unknown>;
}

export interface JobRecord {
  id: string;
  audit_id: string;
  kind: string;
  status: "queued" | "running" | "succeeded" | "failed" | "cancelled";
  attempts: number;
  max_attempts: number;
  priority: number;
  run_after: string;
  locked_by: string | null;
  locked_at: string | null;
  checkpoint: Record<string, unknown>;
  error: string | null;
  created_at: string;
  updated_at: string;
  finished_at: string | null;
}

export interface StageRun {
  id: string;
  audit_id: string;
  job_id: string | null;
  stage: string;
  status: "pending" | "running" | "done" | "skipped" | "failed";
  attempt: number;
  stats: Record<string, unknown>;
  error: string | null;
  started_at: string | null;
  finished_at: string | null;
}

export interface FindingRow {
  id: string;
  audit_id: string;
  specialist: string;
  category: string;
  title: string;
  detail: string | null;
  severity: string;
  confidence: string;
  evidence_ids: string[];
  status: "open" | "accepted" | "dismissed" | "corrected";
  data: Record<string, unknown>;
  created_by: string;
  created_at: string;
  updated_at: string;
}

export interface QuestionRow {
  id: string;
  audit_id: string;
  key: string;
  section: string;
  question: string;
  why: string | null;
  input_type: string;
  options: { value: string; label: string }[];
  answer: unknown;
  answer_state: "unanswered" | "answered" | "unknown" | "not_applicable" | "skipped";
  answered_by: string | null;
  answered_at: string | null;
  priority: number;
  generated_by: string;
}

export interface ShareRow {
  id: string;
  audit_id: string;
  token_hash: string;
  label: string | null;
  expires_at: string | null;
  revoked_at: string | null;
  created_at: string;
  last_viewed_at: string | null;
  view_count: number;
}

export class AuditRepository {
  constructor(private readonly db: Db) {}

  // ---------------------------------------------------------------- audits

  async createAudit(input: NewAudit): Promise<AuditRecord> {
    const row = await this.db.one<AuditRecord>(
      `insert into audits (business_name, website_url, maps_url, source, scout_prospect_id, location, country, language, currency, industry, business_model, metadata, previous_audit_id)
       values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13) returning *`,
      [
        input.businessName,
        input.websiteUrl ?? null,
        input.mapsUrl ?? null,
        input.source ?? "manual",
        input.scoutProspectId ?? null,
        input.location ?? null,
        input.country ?? null,
        input.language ?? "en",
        input.currency ?? "EUR",
        input.industry ?? null,
        input.businessModel ?? null,
        JSON.stringify(input.metadata ?? {}),
        input.previousAuditId ?? null,
      ],
    );
    if (!row) throw new Error("failed to create audit");
    await this.logActivity(row.id, "operator", "audit.created", { businessName: input.businessName });
    return row;
  }

  /**
   * Earlier audits of the same business, newest first.
   * A shared website URL alone is NOT the same business (agencies, test data or
   * shared platforms could collide), so a URL match also requires the same
   * business name; otherwise the exact name decides.
   */
  async priorAudits(audit: Pick<AuditRecord, "id" | "business_name" | "website_url">): Promise<AuditRecord[]> {
    const rows = audit.website_url
      ? await this.db.many<AuditRecord>(
          "select * from audits where id <> $1 and website_url = $2 and lower(business_name) = lower($3) order by created_at desc limit 6",
          [audit.id, audit.website_url, audit.business_name],
        )
      : await this.db.many<AuditRecord>("select * from audits where id <> $1 and lower(business_name) = lower($2) order by created_at desc limit 6", [audit.id, audit.business_name]);
    return rows;
  }

  async getAudit(id: string): Promise<AuditRecord | null> {
    return this.db.one<AuditRecord>("select * from audits where id = $1", [id]);
  }

  async updateAudit(id: string, patch: Partial<Pick<AuditRecord, "business_name" | "website_url" | "maps_url" | "location" | "country" | "language" | "currency" | "industry" | "business_model" | "status" | "metadata">>): Promise<AuditRecord> {
    const entries = Object.entries(patch).filter(([, v]) => v !== undefined);
    if (!entries.length) throw new Error("empty patch");
    const sets = entries.map(([k], i) => `${k} = $${i + 2}`).join(", ");
    const row = await this.db.one<AuditRecord>(`update audits set ${sets}, version = version + 1 where id = $1 returning *`, [id, ...entries.map(([, v]) => v)]);
    if (!row) throw new Error(`audit ${id} not found`);
    await this.logActivity(id, "operator", "audit.updated", { fields: entries.map(([k]) => k) });
    return row;
  }

  async setStatus(id: string, status: AuditStatus): Promise<void> {
    await this.db.query("update audits set status = $2, version = version + 1 where id = $1", [id, status]);
    await this.logActivity(id, "system", `audit.status.${status}`, {});
  }

  async listAudits(): Promise<AuditListRow[]> {
    return this.db.many<AuditListRow>(
      `select a.*, bi.coverage,
              (select j.status from audit_jobs j where j.audit_id = a.id order by j.created_at desc limit 1) as job_status,
              (select s.stage from audit_stage_runs s where s.audit_id = a.id and s.status = 'running' order by s.created_at desc limit 1) as stage
       from audits a left join audit_bi bi on bi.audit_id = a.id
       where a.status <> 'archived'
       order by a.updated_at desc limit 100`,
    );
  }

  async deleteAudit(id: string): Promise<void> {
    await this.db.query("delete from audits where id = $1", [id]);
  }

  // ---------------------------------------------------------------- business intelligence

  async getBi(auditId: string): Promise<{ document: BusinessIntelligence; version: number; coverage: number; confidence: number; updated_at: string } | null> {
    const row = await this.db.one<{ document: BusinessIntelligence; version: number; coverage: string; confidence: string; updated_at: string }>(
      "select document, version, coverage, confidence, updated_at from audit_bi where audit_id = $1",
      [auditId],
    );
    return row ? { ...row, coverage: Number(row.coverage), confidence: Number(row.confidence) } : null;
  }

  /** Save a new BI version atomically (current document + immutable history). */
  async saveBi(auditId: string, document: BusinessIntelligence, actor = "system", coverage = 0, confidence = 0): Promise<number> {
    return this.db.transaction(async (tx) => {
      const existing = await tx.one<{ version: number }>("select version from audit_bi where audit_id = $1 for update", [auditId]);
      const next = (existing?.version ?? 0) + 1;
      await tx.query(
        `insert into audit_bi (audit_id, document, version, coverage, confidence) values ($1,$2,$3,$4,$5)
         on conflict (audit_id) do update set document = excluded.document, version = excluded.version, coverage = excluded.coverage, confidence = excluded.confidence`,
        [auditId, JSON.stringify(document), next, coverage, confidence],
      );
      await tx.query("insert into audit_bi_versions (audit_id, version, document, actor) values ($1,$2,$3,$4)", [auditId, next, JSON.stringify(document), actor]);
      return next;
    });
  }

  // ---------------------------------------------------------------- evidence

  async addEvidence(auditId: string, records: EvidenceRecord[]): Promise<number> {
    let added = 0;
    for (const r of dedupeEvidence(records)) {
      const res = await this.db.query(
        `insert into audit_evidence (audit_id, collector, kind, claim, value, source_url, confidence, content_hash)
         values ($1,$2,$3,$4,$5,$6,$7,$8) on conflict (audit_id, content_hash) do nothing returning id`,
        [auditId, r.collector, r.kind, r.claim, JSON.stringify(r.value ?? {}), r.sourceUrl ?? null, r.confidence, r.contentHash],
      );
      added += res.rows.length;
    }
    return added;
  }

  async listEvidence(auditId: string, kind?: string): Promise<{ id: string; collector: string; kind: string; claim: string; value: unknown; source_url: string | null; confidence: string; observed_at: string }[]> {
    return kind
      ? this.db.many("select id, collector, kind, claim, value, source_url, confidence, observed_at from audit_evidence where audit_id = $1 and kind = $2 order by observed_at", [auditId, kind])
      : this.db.many("select id, collector, kind, claim, value, source_url, confidence, observed_at from audit_evidence where audit_id = $1 order by observed_at", [auditId]);
  }

  // ---------------------------------------------------------------- jobs + stages

  async enqueueJob(auditId: string, kind = "full_audit", priority = 0): Promise<JobRecord> {
    const existing = await this.db.one<JobRecord>(
      "select * from audit_jobs where audit_id = $1 and status in ('queued','running') limit 1",
      [auditId],
    );
    if (existing) return existing; // duplicate prevention
    // A paused audit resumes its previous job instead of stacking a second one.
    const paused = await this.db.one<JobRecord>(
      "select * from audit_jobs where audit_id = $1 and status = 'succeeded' order by created_at desc limit 1",
      [auditId],
    );
    const waiting = await this.db.one("select 1 from audits where id = $1 and status = 'awaiting_answers'", [auditId]);
    if (paused && waiting) {
      const resumed = await this.db.one<JobRecord>(
        "update audit_jobs set status = 'queued', run_after = now(), error = null, finished_at = null, updated_at = now() where id = $1 returning *",
        [paused.id],
      );
      if (resumed) return resumed;
    }
    const row = await this.db.one<JobRecord>(
      "insert into audit_jobs (audit_id, kind, priority) values ($1,$2,$3) returning *",
      [auditId, kind, priority],
    );
    if (!row) throw new Error("failed to enqueue job");
    await this.db.query("update audits set status = 'queued', version = version + 1 where id = $1 and status in ('draft','failed','ready','awaiting_answers')", [auditId]);
    return row;
  }

  async getJob(id: string): Promise<JobRecord | null> {
    return this.db.one<JobRecord>("select * from audit_jobs where id = $1", [id]);
  }

  async latestJob(auditId: string): Promise<JobRecord | null> {
    return this.db.one<JobRecord>("select * from audit_jobs where audit_id = $1 order by created_at desc limit 1", [auditId]);
  }

  /**
   * Claim one queued job. Postgres uses FOR UPDATE SKIP LOCKED; PGlite (single
   * process) uses a plain transactional claim.
   */
  async claimJob(workerId: string, lockTtlMinutes = 30): Promise<JobRecord | null> {
    const skipLocked = this.db.dialect === "postgres" ? " for update skip locked" : " for update";
    return this.db.transaction(async (tx) => {
      // Recover stale locks first.
      await tx.query(
        "update audit_jobs set status = 'queued', locked_by = null, locked_at = null where status = 'running' and locked_at < now() - ($1 || ' minutes')::interval",
        [String(lockTtlMinutes)],
      );
      const row = await tx.one<JobRecord>(
        `select * from audit_jobs where status = 'queued' and run_after <= now() order by priority desc, created_at limit 1${skipLocked}`,
        [],
      );
      if (!row) return null;
      // Conditional claim: without SKIP LOCKED (PGlite, and any driver that
      // cannot lock rows) two concurrent claimers would both read the same
      // queued row. The status predicate makes exactly one update win.
      const claimed = await tx.one<JobRecord>(
        "update audit_jobs set status = 'running', locked_by = $2, locked_at = now(), attempts = attempts + 1, updated_at = now() where id = $1 and status = 'queued' returning *",
        [row.id, workerId],
      );
      return claimed ?? null;
    });
  }

  async finishJob(id: string, status: "succeeded" | "failed" | "queued", error?: string): Promise<void> {
    await this.db.query(
      `update audit_jobs set status = $2, locked_by = null, locked_at = null, error = $3,
         finished_at = case when $2 in ('succeeded','failed') then now() else null end, updated_at = now() where id = $1`,
      [id, status, error ?? null],
    );
  }

  async updateCheckpoint(jobId: string, checkpoint: Record<string, unknown>): Promise<void> {
    await this.db.query("update audit_jobs set checkpoint = $2, updated_at = now() where id = $1", [jobId, JSON.stringify(checkpoint)]);
  }

  async retryJob(jobId: string, delaySeconds = 30): Promise<void> {
    await this.db.query(
      "update audit_jobs set status = 'queued', locked_by = null, locked_at = null, run_after = now() + ($2 || ' seconds')::interval, updated_at = now() where id = $1",
      [jobId, String(delaySeconds)],
    );
  }

  async cancelJobs(auditId: string): Promise<void> {
    await this.db.query("update audit_jobs set status = 'cancelled', finished_at = now(), updated_at = now() where audit_id = $1 and status in ('queued','running')", [auditId]);
  }

  /** Start (or resume) a stage run; returns the attempt number. */
  async startStage(auditId: string, jobId: string, stage: string): Promise<number> {
    const last = await this.db.one<{ attempt: number }>("select max(attempt) as attempt from audit_stage_runs where audit_id = $1 and stage = $2", [auditId, stage]);
    const attempt = (last?.attempt ?? 0) + 1;
    await this.db.query(
      "insert into audit_stage_runs (audit_id, job_id, stage, status, attempt, started_at) values ($1,$2,$3,'running',$4, now()) on conflict (audit_id, stage, attempt) do update set status='running', started_at=now()",
      [auditId, jobId, stage, attempt],
    );
    return attempt;
  }

  async finishStage(auditId: string, stage: string, attempt: number, status: "done" | "skipped" | "failed", stats: Record<string, unknown> = {}, error?: string): Promise<void> {
    await this.db.query(
      "update audit_stage_runs set status = $4, stats = $5, error = $6, finished_at = now() where audit_id = $1 and stage = $2 and attempt = $3",
      [auditId, stage, attempt, status, JSON.stringify(stats), error ?? null],
    );
  }

  async stageStatus(auditId: string): Promise<Record<string, "pending" | "running" | "done" | "skipped" | "failed">> {
    const rows = await this.db.many<{ stage: string; status: string }>(
      `select distinct on (stage) stage, status from audit_stage_runs where audit_id = $1 order by stage, attempt desc`,
      [auditId],
    );
    return Object.fromEntries(rows.map((r) => [r.stage, r.status])) as Record<string, "pending" | "running" | "done" | "skipped" | "failed">;
  }

  /** Latest stats per stage - shown in the UI so skipped stages explain why. */
  async stageDetails(auditId: string): Promise<Record<string, { status: string; stats: Record<string, unknown>; error?: string | null; durationMs?: number }>> {
    const rows = await this.db.many<{ stage: string; status: string; stats: Record<string, unknown>; error: string | null; duration_ms: number | null }>(
      `select distinct on (stage) stage, status, stats, error,
         extract(epoch from (finished_at - started_at)) * 1000 as duration_ms
       from audit_stage_runs where audit_id = $1 order by stage, attempt desc`,
      [auditId],
    );
    return Object.fromEntries(
      rows.map((r) => [
        r.stage,
        {
          status: r.status,
          stats: r.stats ?? {},
          error: r.error,
          // Wall time of the latest attempt; null while it is still running.
          durationMs: r.duration_ms === null ? undefined : Math.round(Number(r.duration_ms)),
        },
      ]),
    );
  }

  /** Whether a stage already completed successfully (for resume). */
  async isStageDone(auditId: string, stage: string): Promise<boolean> {
    const row = await this.db.one("select 1 from audit_stage_runs where audit_id = $1 and stage = $2 and status in ('done','skipped') limit 1", [auditId, stage]);
    return Boolean(row);
  }

  // ---------------------------------------------------------------- findings

  async replaceFindingsFor(auditId: string, specialistPrefixes: string[], findings: { specialist: string; category: string; title: string; detail?: string; severity: string; confidence: string; evidenceIds?: string[]; data?: Record<string, unknown>; createdBy?: string }[]): Promise<void> {
    await this.db.transaction(async (tx) => {
      for (const sp of specialistPrefixes) {
        await tx.query("delete from audit_findings where audit_id = $1 and specialist = $2 and created_by = 'system'", [auditId, sp]);
      }
      for (const f of findings) {
        await tx.query(
          `insert into audit_findings (audit_id, specialist, category, title, detail, severity, confidence, evidence_ids, data, created_by)
           values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)`,
          [auditId, f.specialist, f.category, f.title, f.detail ?? null, f.severity, f.confidence, f.evidenceIds ?? [], JSON.stringify(f.data ?? {}), f.createdBy ?? "system"],
        );
      }
    });
  }

  async listFindings(auditId: string): Promise<FindingRow[]> {
    return this.db.many<FindingRow>("select * from audit_findings where audit_id = $1 order by case severity when 'critical' then 0 when 'high' then 1 when 'medium' then 2 when 'low' then 3 when 'strength' then 4 else 5 end, created_at", [auditId]);
  }

  async setFindingStatus(auditId: string, findingId: string, status: FindingRow["status"]): Promise<void> {
    await this.db.query("update audit_findings set status = $3 where audit_id = $1 and id = $2", [auditId, findingId, status]);
  }

  async setFindingSeverity(auditId: string, findingId: string, severity: string): Promise<void> {
    await this.db.query("update audit_findings set severity = $3 where audit_id = $1 and id = $2", [auditId, findingId, severity]);
  }

  // ---------------------------------------------------------------- assessments

  async saveAssessment(auditId: string, a: SpecialistAssessment): Promise<void> {
    await this.db.query(
      `insert into audit_assessments (audit_id, specialist, status, document, score, summary)
       values ($1,$2,$3,$4,$5,$6)
       on conflict (audit_id, specialist) do update set status = excluded.status, document = excluded.document, score = excluded.score, summary = excluded.summary`,
      [auditId, a.specialist, a.status, JSON.stringify(a), a.score ?? null, a.summary],
    );
  }

  async getAssessments(auditId: string): Promise<SpecialistAssessment[]> {
    const rows = await this.db.many<{ document: SpecialistAssessment }>("select document from audit_assessments where audit_id = $1 order by specialist", [auditId]);
    return rows.map((r) => r.document);
  }

  async getAssessment(auditId: string, specialist: SpecialistId): Promise<SpecialistAssessment | null> {
    const row = await this.db.one<{ document: SpecialistAssessment }>("select document from audit_assessments where audit_id = $1 and specialist = $2", [auditId, specialist]);
    return row?.document ?? null;
  }

  // ---------------------------------------------------------------- questions

  async upsertQuestions(auditId: string, questions: { key: string; section: string; question: string; why?: string; inputType: string; options?: { value: string; label: string }[]; priority?: number; generatedBy?: string }[]): Promise<void> {
    for (const q of questions) {
      await this.db.query(
        `insert into audit_questions (audit_id, key, section, question, why, input_type, options, priority, generated_by)
         values ($1,$2,$3,$4,$5,$6,$7,$8,$9)
         on conflict (audit_id, key) do update set question = excluded.question, why = excluded.why, input_type = excluded.input_type, options = excluded.options
         where audit_questions.answer_state = 'unanswered'`,
        [auditId, q.key, q.section, q.question, q.why ?? null, q.inputType, JSON.stringify(q.options ?? []), q.priority ?? 50, q.generatedBy ?? "system"],
      );
    }
  }

  async listQuestions(auditId: string): Promise<QuestionRow[]> {
    return this.db.many<QuestionRow>("select * from audit_questions where audit_id = $1 order by priority desc, section, created_at", [auditId]);
  }

  async answerQuestion(auditId: string, key: string, answer: unknown, state: QuestionRow["answer_state"], by = "operator"): Promise<void> {
    await this.db.query(
      "update audit_questions set answer = $3, answer_state = $4, answered_by = $5, answered_at = now() where audit_id = $1 and key = $2",
      [auditId, key, answer === undefined ? null : JSON.stringify(answer), state, by],
    );
    await this.logActivity(auditId, by, "question.answered", { key, state });
  }

  async answeredValues(auditId: string): Promise<Record<string, unknown>> {
    const rows = await this.db.many<{ key: string; answer: unknown }>("select key, answer from audit_questions where audit_id = $1 and answer_state = 'answered'", [auditId]);
    return Object.fromEntries(rows.map((r) => [r.key, r.answer]));
  }

  // ---------------------------------------------------------------- financial inputs + scenarios

  async saveFinancialInputs(auditId: string, inputs: Record<string, unknown>, by = "operator"): Promise<void> {
    await this.db.query(
      `insert into audit_financial_inputs (audit_id, inputs, updated_by) values ($1,$2,$3)
       on conflict (audit_id) do update set inputs = excluded.inputs, version = audit_financial_inputs.version + 1, updated_by = excluded.updated_by`,
      [auditId, JSON.stringify(inputs), by],
    );
  }

  async getFinancialInputs(auditId: string): Promise<{ inputs: Record<string, unknown>; version: number } | null> {
    return this.db.one<{ inputs: Record<string, unknown>; version: number }>("select inputs, version from audit_financial_inputs where audit_id = $1", [auditId]);
  }

  async saveScenario(auditId: string, label: string, isBaseline: boolean, assumptions: unknown, results: unknown, createdBy = "system"): Promise<string> {
    const row = await this.db.one<{ id: string }>(
      "insert into audit_scenarios (audit_id, label, is_baseline, assumptions, results, created_by) values ($1,$2,$3,$4,$5,$6) returning id",
      [auditId, label, isBaseline, JSON.stringify(assumptions), JSON.stringify(results), createdBy],
    );
    if (!row) throw new Error("failed to save scenario");
    return row.id;
  }

  /** Replace all baseline scenarios atomically (re-runs never duplicate them). */
  async replaceBaselineScenarios(auditId: string, scenarios: { label: string; assumptions: unknown; results: unknown }[]): Promise<void> {
    await this.db.transaction(async (tx) => {
      await tx.query("delete from audit_scenarios where audit_id = $1 and is_baseline", [auditId]);
      for (const s of scenarios) {
        await tx.query(
          "insert into audit_scenarios (audit_id, label, is_baseline, assumptions, results, created_by) values ($1,$2,true,$3,$4,'system')",
          [auditId, s.label, JSON.stringify(s.assumptions), JSON.stringify(s.results)],
        );
      }
    });
  }

  async listScenarios(auditId: string): Promise<{ id: string; label: string; is_baseline: boolean; assumptions: unknown; results: unknown; created_at: string }[]> {
    return this.db.many("select id, label, is_baseline, assumptions, results, created_at from audit_scenarios where audit_id = $1 order by created_at desc", [auditId]);
  }

  // ---------------------------------------------------------------- reports + reviews

  async saveReport(auditId: string, document: unknown): Promise<void> {
    await this.db.query(
      `insert into audit_reports (audit_id, document) values ($1,$2)
       on conflict (audit_id) do update set document = excluded.document, version = audit_reports.version + 1`,
      [auditId, JSON.stringify(document)],
    );
  }

  async getReport(auditId: string): Promise<{ document: Record<string, unknown>; version: number; approved_at: string | null; approved_by: string | null; updated_at: string } | null> {
    return this.db.one("select document, version, approved_at, approved_by, updated_at from audit_reports where audit_id = $1", [auditId]);
  }

  async approveReport(auditId: string, by: string): Promise<void> {
    await this.db.query("update audit_reports set approved_at = now(), approved_by = $2 where audit_id = $1", [auditId, by]);
    await this.logActivity(auditId, by, "report.approved", {});
  }

  async saveReview(auditId: string, round: number, verdict: string, objections: unknown, resolved: unknown = []): Promise<void> {
    await this.db.query(
      `insert into audit_reviews (audit_id, round, verdict, objections, resolved) values ($1,$2,$3,$4,$5)
       on conflict (audit_id, round) do update set verdict = excluded.verdict, objections = excluded.objections, resolved = excluded.resolved`,
      [auditId, round, verdict, JSON.stringify(objections), JSON.stringify(resolved)],
    );
  }

  async listReviews(auditId: string): Promise<{ round: number; verdict: string; objections: unknown; resolved: unknown; created_at: string }[]> {
    return this.db.many("select round, verdict, objections, resolved, created_at from audit_reviews where audit_id = $1 order by round", [auditId]);
  }

  // ---------------------------------------------------------------- shares

  async createShare(auditId: string, tokenHash: string, label?: string, expiresAt?: string | null): Promise<ShareRow> {
    const row = await this.db.one<ShareRow>(
      "insert into audit_shares (audit_id, token_hash, label, expires_at) values ($1,$2,$3,$4) returning *",
      [auditId, tokenHash, label ?? null, expiresAt ?? null],
    );
    if (!row) throw new Error("failed to create share");
    await this.logActivity(auditId, "operator", "share.created", { label });
    return row;
  }

  async findShareByHash(tokenHash: string): Promise<ShareRow | null> {
    // Filter revocation/expiry in SQL as well as in the caller (defence in depth).
    return this.db.one<ShareRow>("select * from audit_shares where token_hash = $1 and revoked_at is null and (expires_at is null or expires_at > now())", [tokenHash]);
  }

  async recordShareView(id: string): Promise<void> {
    await this.db.query("update audit_shares set last_viewed_at = now(), view_count = view_count + 1 where id = $1", [id]);
  }

  async revokeShare(auditId: string, shareId: string): Promise<void> {
    await this.db.query("update audit_shares set revoked_at = now() where audit_id = $1 and id = $2", [auditId, shareId]);
    await this.logActivity(auditId, "operator", "share.revoked", { shareId });
  }

  async listShares(auditId: string): Promise<ShareRow[]> {
    return this.db.many<ShareRow>("select * from audit_shares where audit_id = $1 order by created_at desc", [auditId]);
  }

  // ---------------------------------------------------------------- notes + activity

  async addNote(auditId: string, body: string, author = "operator"): Promise<void> {
    await this.db.query("insert into audit_notes (audit_id, author, body) values ($1,$2,$3)", [auditId, author, body]);
  }

  async listNotes(auditId: string): Promise<{ id: string; author: string; body: string; created_at: string }[]> {
    return this.db.many("select id, author, body, created_at from audit_notes where audit_id = $1 order by created_at desc", [auditId]);
  }

  async logActivity(auditId: string, actor: string, event: string, detail: Record<string, unknown>): Promise<void> {
    await this.db.query("insert into audit_activity (audit_id, actor, event, detail) values ($1,$2,$3,$4)", [auditId, actor, event, JSON.stringify(detail)]);
  }

  async listActivity(auditId: string, limit = 50): Promise<{ actor: string; event: string; detail: unknown; created_at: string }[]> {
    return this.db.many("select actor, event, detail, created_at from audit_activity where audit_id = $1 order by created_at desc limit $2::int", [auditId, limit]);
  }

  // ---------------------------------------------------------------- usage

  async recordUsage(auditId: string, u: { stage: string; provider: string; model: string; inputTokens: number; outputTokens: number; cost: number; durationMs: number; sessionId?: string }): Promise<void> {
    await this.db.query(
      "insert into audit_usage (audit_id, stage, provider, model, input_tokens, output_tokens, cost, duration_ms, session_id) values ($1,$2,$3,$4,$5,$6,$7,$8,$9)",
      [auditId, u.stage, u.provider, u.model, u.inputTokens, u.outputTokens, u.cost, u.durationMs, u.sessionId ?? null],
    );
  }

  async usageSummary(auditId: string): Promise<{ stage: string; calls: number; input_tokens: number; output_tokens: number; cost: number }[]> {
    return this.db.many(
      "select stage, count(*)::int as calls, sum(input_tokens)::int as input_tokens, sum(output_tokens)::int as output_tokens, sum(cost) as cost from audit_usage where audit_id = $1 group by stage order by stage",
      [auditId],
    );
  }

  // ---------------------------------------------------------------- stage payloads

  async saveStagePayload(auditId: string, stage: string, payload: Record<string, unknown>): Promise<void> {
    await this.db.query(
      `insert into audit_stage_payloads (audit_id, stage, payload) values ($1,$2,$3)
       on conflict (audit_id, stage) do update set payload = excluded.payload, updated_at = now()`,
      [auditId, stage, JSON.stringify(payload)],
    );
  }

  async getStagePayload(auditId: string, stage: string): Promise<Record<string, unknown> | null> {
    const row = await this.db.one<{ payload: Record<string, unknown> }>("select payload from audit_stage_payloads where audit_id = $1 and stage = $2", [auditId, stage]);
    return row?.payload ?? null;
  }

  // ---------------------------------------------------------------- commercial

  async saveCommercial(auditId: string, document: unknown): Promise<void> {
    await this.db.query(
      "insert into audit_commercial (audit_id, document) values ($1,$2) on conflict (audit_id) do update set document = excluded.document",
      [auditId, JSON.stringify(document)],
    );
  }

  async getCommercial(auditId: string): Promise<Record<string, unknown> | null> {
    const row = await this.db.one<{ document: Record<string, unknown> }>("select document from audit_commercial where audit_id = $1", [auditId]);
    return row?.document ?? null;
  }

  // ---------------------------------------------------------------- scout linking

  /** Read-only SCOUT directory (exists only in the OLTRIAN deployment, not in forks). */
  async scoutDirectory(search?: string, limit = 25): Promise<{ company: string; website: string | null; country: string | null; industry: string | null; service_to_sell: string | null; fit_score: string | null; status: string | null }[]> {
    const exists = await this.db.one("select 1 from information_schema.views where table_name = 'audit_scout_directory'");
    if (!exists) return [];
    const like = `%${(search ?? "").trim()}%`;
    return search
      ? this.db.many("select * from audit_scout_directory where company ilike $1 order by company limit $2", [like, limit])
      : this.db.many("select * from audit_scout_directory order by company limit $1", [limit]);
  }

  async getScoutProspect(company: string): Promise<Record<string, unknown> | null> {
    const exists = await this.db.one("select 1 from information_schema.views where table_name = 'audit_scout_directory'");
    if (!exists) return null;
    return this.db.one("select * from audit_scout_directory where company = $1 limit 1", [company]);
  }
}
