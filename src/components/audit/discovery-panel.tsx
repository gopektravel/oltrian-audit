"use client";

/**
 * Live operational discovery (Ollie). The operator sits with the owner and
 * selects a workflow; answers update the impact immediately. Nothing is saved
 * back to the audit - the preliminary report stays the approved baseline, and
 * the owner-confirmed revision is a separate, explicit step.
 *
 * Calculations are the same pure functions the report uses (discovery.ts).
 */

import { useMemo, useState } from "react";
import { computeDiscoveryImpact, DISCOVERY_CATALOGUE, WORKFLOW_PRIORS, type SpecialistId, type WorkflowAnswer } from "@/research/discovery";

const money = (n: number, currency: string) => {
  try {
    return new Intl.NumberFormat("en", { style: "currency", currency, maximumFractionDigits: 0 }).format(n);
  } catch {
    return `${currency} ${Math.round(n).toLocaleString("en")}`;
  }
};



interface Draft {
  executions: number | null;
  minutes: number | null;
  employees: number;
  hourly: number | null;
}

const empty: Draft = { executions: null, minutes: null, employees: 1, hourly: null };

const SPECIALISTS: [SpecialistId, string][] = [
  ["ollie", "Ollie - operations"],
  ["echo", "Echo - communication"],
  ["web", "Web - website"],
  ["spark", "Spark - marketing"],
  ["scout", "Scout - leads"],
];

export function DiscoveryPanel({ currency = "EUR" }: { currency?: string }) {
  const [specialist, setSpecialist] = useState<SpecialistId>("ollie");
  const workflows = DISCOVERY_CATALOGUE[specialist];
  const [workflow, setWorkflow] = useState(workflows[0].id);
  const [drafts, setDrafts] = useState<Record<string, Draft>>({});
  const pickSpecialist = (sp: SpecialistId) => {
    setSpecialist(sp);
    setWorkflow(DISCOVERY_CATALOGUE[sp][0].id);
  };
  const d = drafts[workflow] ?? empty;
  const set = (patch: Partial<Draft>) => setDrafts((all) => ({ ...all, [workflow]: { ...d, ...patch } }));

  const answers: WorkflowAnswer[] = useMemo(
    () =>
      Object.entries(drafts)
        .filter(([, x]) => x.executions !== null && x.minutes !== null)
        .map(([id, x]) => ({
          id,
          label: Object.values(DISCOVERY_CATALOGUE).flat().find((w) => w.id === id)?.label ?? id,
          executionsPerMonth: x.executions!,
          minutesPerExecution: x.minutes!,
          employees: x.employees,
          hourlyCost: x.hourly ?? 40,
          feasibility: WORKFLOW_PRIORS[id]?.feasibility ?? 0.6,
          savingsShare: WORKFLOW_PRIORS[id]?.savingsShare ?? 0.75,
        })),
    [drafts],
  );
  const impact = useMemo(() => computeDiscoveryImpact(answers), [answers]);

  const field = "mt-1 h-9 w-full rounded-lg border border-line bg-paper px-2.5 text-[13px] text-charcoal outline-none focus:border-forest";
  return (
    <div className="grid gap-4 md:grid-cols-[1fr_320px]">
      <div className="rounded-[var(--radius-card)] border border-line bg-paper p-5">
        <div className="eyebrow mb-2">Who is being discovered</div>
        <div className="mb-4 flex flex-wrap gap-1.5">
          {SPECIALISTS.map(([id, label]) => (
            <button
              key={id}
              type="button"
              onClick={() => pickSpecialist(id)}
              aria-pressed={specialist === id}
              className={`rounded-full border px-3 py-1 text-[12px] transition-colors ${specialist === id ? "border-forest bg-forest text-ivory" : "border-line text-muted hover:border-forest hover:text-forest"}`}
            >
              {label}
            </button>
          ))}
        </div>
        <div className="eyebrow mb-2">Workflow</div>
        <div className="flex flex-wrap gap-1.5">
          {workflows.map(({ id, label }) => (
            <button
              key={id}
              type="button"
              onClick={() => setWorkflow(id)}
              aria-pressed={workflow === id}
              className={`rounded-full border px-3 py-1 text-[12px] transition-colors ${workflow === id ? "border-forest bg-forest text-ivory" : "border-line text-muted hover:border-forest hover:text-forest"}`}
            >
              {label}
              {drafts[id]?.executions != null && <span className="ml-1 text-lime" aria-hidden>•</span>}
            </button>
          ))}
        </div>
        <div className="mt-5 grid gap-3 sm:grid-cols-2">
          <label className="block">
            <span className="text-[12px] text-muted">How many {workflow} tasks per month?</span>
            <input type="number" min={0} inputMode="numeric" placeholder="e.g. 25" value={d.executions ?? ""} onChange={(e) => set({ executions: e.target.value === "" ? null : Number(e.target.value) })} className={field} />
          </label>
          <label className="block">
            <span className="text-[12px] text-muted">How many minutes does each take?</span>
            <input type="number" min={0} inputMode="numeric" placeholder="e.g. 20" value={d.minutes ?? ""} onChange={(e) => set({ minutes: e.target.value === "" ? null : Number(e.target.value) })} className={field} />
          </label>
          <label className="block">
            <span className="text-[12px] text-muted">How many people are involved?</span>
            <input type="number" min={1} inputMode="numeric" value={d.employees} onChange={(e) => set({ employees: Math.max(1, Number(e.target.value) || 1) })} className={field} />
          </label>
          <label className="block">
            <span className="text-[12px] text-muted">Hourly cost (leave empty to assume {money(40, currency)})</span>
            <input type="number" min={0} inputMode="decimal" placeholder="40" value={d.hourly ?? ""} onChange={(e) => set({ hourly: e.target.value === "" ? null : Number(e.target.value) })} className={field} />
          </label>
        </div>
        {answers.length > 0 && (
          <ul className="mt-5 space-y-1 border-t border-line pt-3 text-[12px] text-muted">
            {impact.workflows.map((w) => (
              <li key={w.id} className="flex justify-between gap-3">
                <span>{w.label}</span>
                <span className="tabular-nums">{w.recoverableHours} h/mo</span>
              </li>
            ))}
          </ul>
        )}
      </div>

      <aside className="rounded-[var(--radius-card)] border border-forest/20 bg-forest p-5 text-ivory" aria-live="polite">
        <div className="font-mono text-[10px] uppercase tracking-[0.18em] text-ivory/50">Operational impact</div>
        <dl className="mt-3 space-y-3 text-[13px]">
          <div className="flex justify-between gap-3"><dt className="text-ivory/60">Current workload</dt><dd className="tabular-nums">{impact.totals.hoursMonthly} h/mo</dd></div>
          <div className="flex justify-between gap-3"><dt className="text-ivory/60">Recoverable</dt><dd className="tabular-nums text-lime">{impact.totals.recoverableHoursMonthly} h/mo</dd></div>
          <div className="flex justify-between gap-3"><dt className="text-ivory/60">Working days / year</dt><dd className="tabular-nums">{impact.totals.recoverableDaysPerYear}</dd></div>
          <div className="flex justify-between gap-3"><dt className="text-ivory/60">Capacity value / mo</dt><dd className="tabular-nums">{money(impact.totals.recoveredValueMonthly, currency)}</dd></div>
        </dl>
        <p className="mt-4 text-[11px] leading-relaxed text-ivory/50">
          Recovered capacity is not cash: it becomes money when you redeploy the time. Figures update as you answer.
        </p>
      </aside>
    </div>
  );
}
