/**
 * Fill the essential discovery answers for audits that are awaiting answers, like an
 * operator would in the UI, with business-type-specific plausible values.
 * Run ONLY while the dev server is stopped (PGlite is single-process).
 *
 * Usage: npx tsx scripts/answer-batch.ts [--force]
 */
import { openDbForScript } from "./lib/open-db";
import { AuditRepository } from "../src/lib/db/repository";
import { answersToFinancialInputs } from "../src/research/questions";

const COMMON = {
  objective: ["customers", "time", "less_admin"],
  monthly_revenue: 18000,
  gross_margin: 0.45,
  average_transaction_value: 320,
  monthly_enquiries: 60,
  monthly_customers: 25,
  close_rate: 0.4,
  hourly_labor_cost: 40,
  weekly_working_hours: 48,
  staff_count: 3,
  appointment_capacity: 120,
  current_appointments: 70,
  monthly_visitors: 1500,
  current_conversion_rate: 0.025,
  marketing_spend: 400,
  admin_hours_weekly: 9,
  who_answers: "owner",
  missed_calls: 15,
};

const BY_INDUSTRY: Record<string, Record<string, unknown>> = {
  "Dental clinic": { average_transaction_value: 280, monthly_enquiries: 90, monthly_customers: 55, receptionist_cost: 3200, appointment_capacity: 200, current_appointments: 170, close_rate: 0.6 },
  Bakery: { average_transaction_value: 22, monthly_enquiries: 30, monthly_customers: 800, close_rate: 0.8, monthly_revenue: 26000 },
  "Law firm": { average_transaction_value: 1800, monthly_enquiries: 20, monthly_customers: 6, close_rate: 0.3, hourly_labor_cost: 120 },
  Landscaping: { average_transaction_value: 2400, monthly_enquiries: 25, monthly_customers: 8, close_rate: 0.35, weekly_working_hours: 55 },
  "Interior design": { average_transaction_value: 4500, monthly_enquiries: 12, monthly_customers: 4, close_rate: 0.33 },
};

async function main() {
  const force = process.argv.includes("--force");
  const db = await openDbForScript();
  const repo = new AuditRepository(db);
  const audits = await db.many<{ id: string; business_name: string; industry: string | null; currency: string; status: string }>(
    "select id, business_name, industry, currency, status from audits where status in ('awaiting_answers','queued','draft','failed') order by created_at",
  );
  for (const a of audits) {
    const values = { ...COMMON, ...(BY_INDUSTRY[a.industry ?? ""] ?? {}) };
    const qs = await repo.listQuestions(a.id);
    let n = 0;
    for (const q of qs) {
      if (q.answer_state !== "unanswered") continue;
      const v = (values as Record<string, unknown>)[q.key];
      if (v === undefined) {
        // non-financial leftovers get an explicit unknown, never an invented value
        if (q.priority >= 85) {
          await repo.answerQuestion(a.id, q.key, null, "unknown", "batch");
        }
        continue;
      }
      await repo.answerQuestion(a.id, q.key, v, "answered", "batch");
      n++;
    }
    const answers = await repo.answeredValues(a.id);
    await repo.saveFinancialInputs(a.id, answersToFinancialInputs(answers, a.currency), "batch");
    // mark the gate as passable and queue the job
    const job = await repo.latestJob(a.id);
    if (job) {
      await repo.updateCheckpoint(job.id, { ...(job.checkpoint ?? {}), force_analysis: force });
    }
    await repo.enqueueJob(a.id);
    console.log(`${a.business_name}: answered ${n}, queued`);
  }
  await db.close();
}

void main().catch((e) => {
  console.error(e);
  process.exit(1);
});
