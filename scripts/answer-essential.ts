/** Answers the essential questions of an audit for demo/testing, like an operator would. */
import { openDbForScript } from "./lib/open-db";
import { AuditRepository } from "../src/lib/db/repository";

const DEMO_ANSWERS: Record<string, unknown> = {
  monthly_revenue: 8000,
  gross_margin: 0.4,
  average_transaction_value: 1500,
  monthly_enquiries: 40,
  monthly_customers: 8,
  close_rate: 0.3,
  hourly_labor_cost: 45,
  weekly_working_hours: 52,
  staff_count: 3,
  missed_calls: 12,
  objective: ["customers", "less_admin", "time"],
  who_answers: "owner",
  appointment_capacity: 40,
  current_appointments: 24,
  monthly_visitors: 1200,
  current_conversion_rate: 0.02,
  marketing_spend: 500,
  admin_hours_weekly: 10,
};

async function main() {
  const auditId = process.argv[2];
  if (!auditId) throw new Error("usage: answer-essential.ts <auditId>");
  const db = await openDbForScript();
  const repo = new AuditRepository(db);
  const questions = await repo.listQuestions(auditId);
  let answered = 0;
  for (const q of questions) {
    if (q.answer_state !== "unanswered") continue;
    const v = DEMO_ANSWERS[q.key];
    if (v === undefined) continue;
    await repo.answerQuestion(auditId, q.key, v, "answered", "demo");
    answered++;
  }
  const answers = await repo.answeredValues(auditId);
  const { answersToFinancialInputs } = await import("../src/research/questions");
  const audit = await repo.getAudit(auditId);
  await repo.saveFinancialInputs(auditId, answersToFinancialInputs(answers, audit?.currency ?? "EUR"), "answers");
  console.log(`answered ${answered}; total answered ${Object.keys(answers).length}`);
  await db.close();
}

void main().catch((e) => { console.error(e); process.exit(1); });
