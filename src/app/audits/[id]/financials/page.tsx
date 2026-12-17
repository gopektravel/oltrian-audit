import { notFound } from "next/navigation";
import { getRepo } from "@/lib/server";
import { Button, Card, SectionTitle } from "@/components/ui/kit";
import { formatMoney } from "@/finance/engine";
import { saveFinancialsAction } from "../../actions";

const FIELDS: { key: string; label: string; hint?: string; kind?: "currency" | "percent" }[] = [
  { key: "monthlyRevenue", label: "Monthly revenue", kind: "currency" },
  { key: "grossMargin", label: "Gross margin", kind: "percent" },
  { key: "averageTransactionValue", label: "Average customer value", kind: "currency" },
  { key: "monthlyCustomers", label: "Customers / month" },
  { key: "closeRate", label: "Enquiry close rate", kind: "percent" },
  { key: "monthlyVisitors", label: "Website visitors / month" },
  { key: "currentConversionRate", label: "Website conversion", kind: "percent" },
  { key: "missedCallsPerMonth", label: "Missed calls / month" },
  { key: "hourlyLaborCost", label: "Internal hourly cost", kind: "currency" },
  { key: "weeklyWorkingHours", label: "Owner hours / week" },
  { key: "appointmentCapacityMonthly", label: "Appointment capacity / month" },
  { key: "currentAppointmentsMonthly", label: "Appointments now / month" },
  { key: "marketingSpendMonthly", label: "Marketing spend / month", kind: "currency" },
  { key: "customerAcquisitionCost", label: "Cost per customer", kind: "currency" },
  { key: "implementationCost", label: "One-time implementation budget", kind: "currency" },
  { key: "recurringCostMonthly", label: "Monthly tools / management budget", kind: "currency" },
];

export default async function FinancialsPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const repo = await getRepo();
  const audit = await repo.getAudit(id);
  if (!audit) notFound();
  const saved = await repo.getFinancialInputs(id);
  const inputs = (saved?.inputs ?? {}) as Record<string, unknown>;
  const scenarios = (await repo.listScenarios(id)).filter((s) => s.label.endsWith("baseline"));

  return (
    <div className="mx-auto max-w-4xl space-y-6">
      <SectionTitle
        eyebrow="Financial model"
        title="The numbers behind the report"
        sub="Deterministic calculations only - no AI does arithmetic here. Values come from the owner's answers and can be corrected by hand; every scenario shows its assumptions."
      />
      <Card className="p-5 md:p-6">
        <form action={saveFinancialsAction.bind(null, id)} className="space-y-5">
          <div className="flex items-center justify-between">
            <div className="eyebrow">Inputs {saved ? `· v${saved.version}` : "· none yet"}</div>
            <label className="flex items-center gap-2 text-[13px] text-muted">
              Currency
              <input name="currency" defaultValue={String(inputs.currency ?? audit.currency)} className="h-8 w-20 rounded-lg border border-line bg-paper px-2 font-mono text-[12px] uppercase" />
            </label>
          </div>
          <div className="grid gap-4 sm:grid-cols-2 md:grid-cols-3">
            {FIELDS.map((f) => (
              <label key={f.key} className="block">
                <span className="eyebrow">{f.label}{f.kind === "percent" ? " (0-1 or %)" : ""}</span>
                <input
                  name={f.key}
                  defaultValue={inputs[f.key] === undefined ? "" : String(inputs[f.key])}
                  inputMode="decimal"
                  className="mt-1.5 h-10 w-full rounded-lg border border-line bg-paper px-3 text-sm tabular-nums outline-none focus:border-forest"
                />
              </label>
            ))}
          </div>
          <div className="flex items-center gap-3 border-t border-line pt-4">
            <Button type="submit">Save inputs</Button>
            <span className="text-xs text-muted">Saving does not overwrite approved baselines - new scenarios are computed separately.</span>
          </div>
        </form>
      </Card>

      {scenarios.length > 0 && (
        <Card className="overflow-hidden">
          <div className="border-b border-line px-5 py-3"><div className="eyebrow">Computed baselines</div></div>
          <div className="grid gap-0 md:grid-cols-3">
            {(["conservative", "base", "optimistic"] as const).map((profile) => {
              const s = scenarios.find((x) => x.label === `${profile} baseline`);
              if (!s) return null;
              const r = s.results as { totals: { profitMonthly: number; capacityHoursMonthly: number; paybackMonths: number | null; roiPercent: number | null } };
              return (
                <div key={profile} className={`p-5 ${profile === "base" ? "bg-forest text-ivory" : ""}`}>
                  <div className={`eyebrow ${profile === "base" ? "!text-ivory/60" : ""}`}>{profile}</div>
                  <div className={`display mt-2 text-2xl tabular-nums ${profile === "base" ? "text-ivory" : "text-forest"}`}>
                    {formatMoney(r.totals.profitMonthly, audit.currency)}<span className="text-xs font-normal opacity-60"> / mo profit</span>
                  </div>
                  <div className={`mt-2 space-y-1 text-[12px] ${profile === "base" ? "text-ivory/70" : "text-muted"}`}>
                    <div>{Math.round(r.totals.capacityHoursMonthly)} h/month freed</div>
                    <div>payback {r.totals.paybackMonths ? `${r.totals.paybackMonths} months` : "n/a"}</div>
                    <div>ROI {r.totals.roiPercent !== null ? `${Math.round(r.totals.roiPercent)}%` : "n/a"}</div>
                  </div>
                </div>
              );
            })}
          </div>
        </Card>
      )}
    </div>
  );
}
