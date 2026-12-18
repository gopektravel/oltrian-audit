/**
 * Operational discovery: the live calculator behind the Ollie discovery
 * experience. Pure functions shared by the server (report) and the client
 * (interactive sliders), so what the owner sees while answering is exactly
 * what the report computes.
 *
 * The model is deliberately transparent:
 *   minutes/month = executions x minutes x employees
 *   automatable   = minutes x feasibility
 *   recoverable   = automatable x savingsShare
 * and it distinguishes recovered capacity from actual cash.
 */

export interface WorkflowAnswer {
  /** Stable workflow id, e.g. "invoicing". */
  id: string;
  label: string;
  executionsPerMonth: number;
  minutesPerExecution: number;
  employees: number;
  /** 0..1 - how much of this work a tool could realistically take over. */
  feasibility: number;
  /** 0..1 - share of the automatable work that is actually recovered (rest is oversight). */
  savingsShare: number;
  hourlyCost: number;
}

export interface WorkflowImpact {
  id: string;
  label: string;
  hoursMonthly: number;
  automatableHours: number;
  recoverableHours: number;
  laborCostMonthly: number;
  recoveredValueMonthly: number;
  /** Days of 8h work per year. */
  daysPerYear: number;
}

export interface DiscoveryImpact {
  workflows: WorkflowImpact[];
  totals: {
    hoursMonthly: number;
    recoverableHoursMonthly: number;
    recoverableDaysPerYear: number;
    recoveredValueMonthly: number;
    recoveredValueAnnual: number;
  };
}

const round1 = (n: number) => Math.round(n * 10) / 10;

export function computeWorkflowImpact(w: WorkflowAnswer): WorkflowImpact {
  const minutes = Math.max(0, w.executionsPerMonth) * Math.max(0, w.minutesPerExecution) * Math.max(1, w.employees);
  const automatable = minutes * clamp01(w.feasibility);
  const recoverable = automatable * clamp01(w.savingsShare);
  const laborCost = (minutes / 60) * Math.max(0, w.hourlyCost);
  const recoveredValue = (recoverable / 60) * Math.max(0, w.hourlyCost);
  return {
    id: w.id,
    label: w.label,
    hoursMonthly: round1(minutes / 60),
    automatableHours: round1(automatable / 60),
    recoverableHours: round1(recoverable / 60),
    laborCostMonthly: round1(laborCost),
    recoveredValueMonthly: round1(recoveredValue),
    daysPerYear: round1((recoverable / 60) * 12 / 8),
  };
}

export function computeDiscoveryImpact(answers: WorkflowAnswer[]): DiscoveryImpact {
  const workflows = answers.map(computeWorkflowImpact);
  const sum = (f: (w: WorkflowImpact) => number) => workflows.reduce((s, w) => s + f(w), 0);
  const recoverableHoursMonthly = round1(sum((w) => w.recoverableHours));
  const recoveredValueMonthly = round1(sum((w) => w.recoveredValueMonthly));
  return {
    workflows,
    totals: {
      hoursMonthly: round1(sum((w) => w.hoursMonthly)),
      recoverableHoursMonthly,
      recoverableDaysPerYear: round1((recoverableHoursMonthly * 12) / 8),
      recoveredValueMonthly,
      recoveredValueAnnual: round1(recoveredValueMonthly * 12),
    },
  };
}

function clamp01(n: number): number {
  return !Number.isFinite(n) ? 0 : Math.max(0, Math.min(1, n));
}

/** Default feasibility priors per common workflow (conservative). */
export const WORKFLOW_PRIORS: Record<string, { feasibility: number; savingsShare: number }> = {
  invoicing: { feasibility: 0.85, savingsShare: 0.8 },
  quotations: { feasibility: 0.6, savingsShare: 0.75 },
  scheduling: { feasibility: 0.7, savingsShare: 0.75 },
  "customer follow-up": { feasibility: 0.75, savingsShare: 0.75 },
  "customer onboarding": { feasibility: 0.6, savingsShare: 0.7 },
  administration: { feasibility: 0.65, savingsShare: 0.75 },
  "data entry": { feasibility: 0.85, savingsShare: 0.8 },
  reporting: { feasibility: 0.7, savingsShare: 0.7 },
  "document processing": { feasibility: 0.8, savingsShare: 0.75 },
  inventory: { feasibility: 0.6, savingsShare: 0.7 },
  recruitment: { feasibility: 0.4, savingsShare: 0.6 },
  "internal communication": { feasibility: 0.5, savingsShare: 0.7 },
};
