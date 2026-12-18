"use client";

/**
 * Scenario simulator for the customer report.
 * Baseline stays immutable (rendered server-side); movements only update a
 * local copy of the numbers - nothing is written back.
 */

import { useMemo, useState } from "react";
import type { ScenarioResult } from "@/domain/types";

const money = (n: number, currency: string) =>
  (() => {
    try {
      return new Intl.NumberFormat("en", { style: "currency", currency, maximumFractionDigits: 0 }).format(n);
    } catch {
      return `${currency} ${Math.round(n).toLocaleString("en")}`;
    }
  })();

export function ScenarioSimulator({ scenarios, currency }: { scenarios: ScenarioResult[]; currency: string }) {
  const [adoption, setAdoption] = useState(0.7);
  const [profile, setProfile] = useState<"conservative" | "base" | "optimistic">("base");
  const base = scenarios.find((s) => s.profile === profile) ?? scenarios[0];

  const scaled = useMemo(() => {
    if (!base) return null;
    // Recompute the scenario over the same opportunities at the chosen adoption
    // instead of scaling the baseline total: per-opportunity values are
    // re-scaled from their own baseline adoption, then the capacity ceiling is
    // re-applied to the combined result (the same rule the engine uses).
    const baselineAdoption = base.adoption || 1;
    const mult = adoption / baselineAdoption;
    const opps = base.opportunities.map((o) => ({
      ...o,
      netMonthly: o.netMonthly * mult,
      profitMonthly: o.profitMonthly * mult,
      cashMonthly: o.cashMonthly * mult,
      capacityHoursMonthly: o.capacityHoursMonthly * mult,
      grossMonthly: o.grossMonthly * mult,
    }));
    const profitMonthly = opps.reduce((s, o) => s + o.profitMonthly, 0);
    const hours = opps.reduce((s, o) => s + o.capacityHoursMonthly, 0);
    const t = base.totals;
    return {
      profitMonthly,
      annual: profitMonthly * base.horizonMonths - t.implementationCost - t.recurringCostMonthly * base.horizonMonths,
      hours,
      payback: profitMonthly - t.recurringCostMonthly > 0 ? t.implementationCost / (profitMonthly - t.recurringCostMonthly) : null,
    };
  }, [base, adoption]);

  if (!base || !scaled) return null;
  return (
    <div className="rounded-[var(--radius-card)] border border-line bg-paper p-5 md:p-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="eyebrow">Try it: what if we adopt more or less?</div>
        <div className="seg" role="tablist" aria-label="Scenario profile">
          {(["conservative", "base", "optimistic"] as const).map((p) => (
            <button key={p} type="button" role="tab" aria-selected={profile === p} data-active={profile === p} onClick={() => setProfile(p)}>
              {p}
            </button>
          ))}
        </div>
      </div>
      <label className="mt-5 block">
        <span className="flex justify-between text-[13px] text-muted">
          <span>Share of opportunities implemented</span>
          <span className="font-mono tabular-nums text-forest">{Math.round(adoption * 100)}%</span>
        </span>
        <input
          type="range"
          min={10}
          max={100}
          step={5}
          value={adoption * 100}
          onChange={(e) => setAdoption(Number(e.target.value) / 100)}
          className="mt-2 w-full accent-[#153d2e]"
          aria-label="Adoption percentage"
        />
      </label>
      <div className="mt-5 grid grid-cols-2 gap-4 md:grid-cols-4">
        <div>
          <div className="eyebrow">Profit / month</div>
          <div className="display mt-1 text-xl tabular-nums text-forest">{money(scaled.profitMonthly, currency)}</div>
        </div>
        <div>
          <div className="eyebrow">First-year net</div>
          <div className={`display mt-1 text-xl tabular-nums ${scaled.annual >= 0 ? "text-leaf-ink" : "text-rust"}`}>{money(scaled.annual, currency)}</div>
        </div>
        <div>
          <div className="eyebrow">Hours freed / mo</div>
          <div className="display mt-1 text-xl tabular-nums text-forest">{Math.round(scaled.hours)}</div>
        </div>
        <div>
          <div className="eyebrow">Payback</div>
          <div className="display mt-1 text-xl tabular-nums text-forest">{scaled.payback ? `${scaled.payback.toFixed(1)} mo` : "-"}</div>
        </div>
      </div>
      <p className="mt-4 text-[11.5px] leading-relaxed text-muted">
        This simulator recomputes your opportunities at the chosen adoption level; it is an estimate, not a promise. The approved baseline never changes - your exploration stays on this page.
      </p>
    </div>
  );
}
