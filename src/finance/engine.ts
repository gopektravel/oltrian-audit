/**
 * Deterministic financial intelligence engine.
 *
 * Pure functions only: same inputs -> same outputs, no AI, no clocks, no randomness.
 * Every calculator returns an OpportunityResult with explicit assumptions and warnings
 * so the report can be honest about what is modelled versus measured.
 */

import type {
  AdminTask,
  FinancialInputs,
  OpportunityResult,
  ScenarioAssumptions,
  ScenarioResult,
} from "../domain/types";

export const SUPPORTED_CURRENCIES = [
  "EUR", "USD", "GBP", "AUD", "CAD", "CHF", "SEK", "NOK", "DKK", "PLN", "INR", "BRL", "MXN", "ZAR", "JPY", "AED", "SGD", "NZD",
] as const;

export function isValidCurrency(code: string): boolean {
  return /^[A-Z]{3}$/.test(code);
}

export function formatMoney(amount: number, currency: string, locale = "en"): string {
  if (isValidCurrency(currency)) {
    try {
      return new Intl.NumberFormat(locale, { style: "currency", currency, maximumFractionDigits: 0 }).format(amount);
    } catch {
      // fall through to plain formatting for codes this runtime does not know
    }
  }
  return `${currency} ${Math.round(amount).toLocaleString("en-US")}`;
}

const clamp01 = (n: number) => Math.min(1, Math.max(0, n));
const round2 = (n: number) => Math.round(n * 100) / 100;

function profileMultiplier(profile: ScenarioAssumptions["profile"]): number {
  return profile === "conservative" ? 0.6 : profile === "optimistic" ? 1.35 : 1;
}

function baseResult(id: string, title: string, specialist: OpportunityResult["specialist"]): OpportunityResult {
  return {
    id,
    specialist,
    title,
    grossMonthly: 0,
    netMonthly: 0,
    cashMonthly: 0,
    capacityHoursMonthly: 0,
    profitMonthly: 0,
    assumptions: [],
    warnings: [],
    inputs: {},
  };
}

/**
 * Effective margin: contribution margin wins, else gross margin, else unknown.
 * An unknown margin returns null so callers keep profit unknown instead of
 * treating gross revenue as profit.
 */
export function effectiveMargin(inputs: FinancialInputs, result: OpportunityResult): number | null {
  const m = inputs.contributionMargin ?? inputs.grossMargin;
  if (m === undefined || m === null) {
    result.warnings.push("No margin provided; profit is unknown (revenue shown separately, never as profit).");
    return null;
  }
  return clamp01(m);
}

// ---------------------------------------------------------------- automation

/**
 * Administrative automation (Ollie).
 *
 * Per task: monthly executions x minutes x employees = minutes/month, x hourlyCost = labor cost.
 * Automatable minutes = minutes x feasibility. Real savings = automatable cost x savingsShare
 * (default 0.8, the rest is oversight/review).
 */
export function calcAutomation(
  tasks: AdminTask[],
  inputs: FinancialInputs,
  profile: ScenarioAssumptions["profile"] = "base",
): OpportunityResult {
  const r = baseResult("automation", "Administrative automation", "ollie");
  if (!tasks.length) {
    r.warnings.push("No administrative tasks were inventoried.");
    return r;
  }
  const fallbackHourly = inputs.hourlyLaborCost ?? 0;
  let minutesMonthly = 0;
  let automatableMinutes = 0;
  let laborCost = 0;
  let savedCost = 0;

  for (const t of tasks) {
    const hourly = t.hourlyCost > 0 ? t.hourlyCost : fallbackHourly;
    const minutes = Math.max(0, t.frequencyPerMonth) * Math.max(0, t.minutesPerExecution) * Math.max(1, t.employeesInvolved);
    const feasibility = clamp01(t.automationFeasibility);
    const share = clamp01(t.savingsShare ?? (t.requiresHumanOversight ? 0.6 : 0.8));
    minutesMonthly += minutes;
    automatableMinutes += minutes * feasibility;
    laborCost += (minutes / 60) * hourly;
    savedCost += (minutes / 60) * hourly * feasibility * share;
  }

  const mult = profileMultiplier(profile);
  const capacityHours = (automatableMinutes / 60) * mult;
  r.capacityHoursMonthly = round2(capacityHours);
  r.grossMonthly = round2(savedCost * mult);
  // Capacity hours are only cash when the business is over capacity or payroll is cut.
  const overCapacity = isOverCapacity(inputs);
  r.cashMonthly = overCapacity ? r.grossMonthly : 0;
  r.netMonthly = r.grossMonthly;
  r.profitMonthly = overCapacity ? r.grossMonthly : 0;
  r.inputs = {
    minutesMonthly: round2(minutesMonthly),
    automatableMinutes: round2(automatableMinutes),
    laborCostMonthly: round2(laborCost),
    overCapacity: overCapacity ? 1 : 0,
  };
  r.assumptions.push(
    `Savings model: ${Math.round(automatableMinutes / 60)} h/month automatable; ${
      overCapacity ? "counted as cash because capacity is constrained" : "kept as freed capacity because the business has spare capacity"
    }.`,
  );
  if (!overCapacity) r.warnings.push("Freed time is capacity, not cash: you must redeploy it to realize value.");
  if (fallbackHourly === 0 && tasks.some((t) => t.hourlyCost <= 0)) {
    r.warnings.push("Some tasks had no hourly cost; their time value is 0.");
  }
  return r;
}

/** Rough capacity signal: appointments at (or near) the ceiling or high working hours. */
export function isOverCapacity(inputs: FinancialInputs): boolean {
  const capped =
    inputs.appointmentCapacityMonthly && inputs.currentAppointmentsMonthly !== undefined
      ? inputs.currentAppointmentsMonthly >= 0.85 * inputs.appointmentCapacityMonthly
      : false;
  const longHours = inputs.weeklyWorkingHours !== undefined && inputs.weeklyWorkingHours >= 50;
  return Boolean(capped || longHours);
}

// ---------------------------------------------------------------- web conversion

/**
 * Website conversion improvement (Web).
 *
 * additionalEnquiries = visitors x lift x currentConversion, where lift is a
 * conservative relative improvement of the conversion rate.
 */
export function calcWebConversion(
  inputs: FinancialInputs,
  profile: ScenarioAssumptions["profile"] = "base",
  opts: { relativeLift?: number } = {},
): OpportunityResult {
  const r = baseResult("web_conversion", "Website conversion improvement", "web");
  const visitors = inputs.monthlyVisitors ?? 0;
  const conv = inputs.currentConversionRate;
  const aov = inputs.averageTransactionValue ?? inputs.averageDealValue;
  if (!Number.isFinite(visitors) || visitors <= 0 || conv === undefined || !Number.isFinite(conv) || aov === undefined || !Number.isFinite(aov) || aov <= 0) {
    r.warnings.push("Needs monthly visitors, current conversion rate and average transaction value.");
    return r;
  }
  const lift = clamp01(opts.relativeLift ?? 0.2) * profileMultiplier(profile);
  const additionalCustomers = visitors * clamp01(conv) * lift * clamp01(inputs.closeRate ?? 1);
  const margin = effectiveMargin(inputs, r);
  r.grossMonthly = round2(additionalCustomers * aov);
  r.profitMonthly = margin === null ? 0 : round2(additionalCustomers * aov * margin);
  // Additional demand only converts into profit while capacity remains.
  const capped = applyCapacityCap(inputs, additionalCustomers, r);
  r.netMonthly = round2(capped * aov);
  r.inputs = { visitors, conversionRate: conv, relativeLift: round2(lift), additionalCustomers: round2(additionalCustomers), cappedCustomers: round2(capped) };
  r.assumptions.push(`Conversion modelled ${Math.round(lift * 100)}% relative improvement, not a guarantee.`);
  return r;
}

/** Limits extra customers by appointment ceiling; warns when constrained. */
function applyCapacityCap(inputs: FinancialInputs, additionalCustomers: number, r: OpportunityResult): number {
  if (inputs.appointmentCapacityMonthly !== undefined && inputs.currentAppointmentsMonthly !== undefined) {
    const spare = Math.max(0, inputs.appointmentCapacityMonthly - inputs.currentAppointmentsMonthly);
    if (additionalCustomers > spare) {
      r.warnings.push(`Capacity limits demand: only ${Math.round(spare)} of ${Math.round(additionalCustomers)} extra customers can be served without more staff.`);
      return spare;
    }
  }
  return additionalCustomers;
}

// ---------------------------------------------------------------- missed enquiries

/**
 * Missed-call / missed-enquiry recovery (Echo).
 *
 * recovered = missed x recoveryRate x closeRate; revenue = recovered x value.
 */
export function calcMissedEnquiries(
  inputs: FinancialInputs,
  profile: ScenarioAssumptions["profile"] = "base",
): OpportunityResult {
  const r = baseResult("missed_enquiries", "Missed enquiry recovery", "echo");
  const missed = inputs.missedEnquiriesPerMonth ?? inputs.missedCallsPerMonth ?? 0;
  const value = inputs.averageTransactionValue ?? inputs.averageDealValue;
  const close = clamp01(inputs.closeRate ?? 0.33);
  if (!missed || !value) {
    r.warnings.push("Needs missed enquiries per month and average transaction/deal value.");
    return r;
  }
  const baseRecovery = clamp01(inputs.missedEnquiryRecoveryRate ?? 0.5);
  const mult = profileMultiplier(profile);
  const recovered = missed * clamp01(baseRecovery * mult);
  const won = recovered * close;
  const margin = effectiveMargin(inputs, r);
  r.grossMonthly = round2(won * value);
  r.profitMonthly = margin === null ? 0 : round2(won * value * margin);
  r.netMonthly = round2(applyCapacityCap(inputs, won, r) * value);
  r.inputs = { missed, recoveryRate: round2(baseRecovery * mult), recovered: round2(recovered), won: round2(won) };
  r.assumptions.push(`Assumes ${Math.round(baseRecovery * mult * 100)}% of missed enquiries can be recovered and ${Math.round(close * 100)}% of those close.`);
  return r;
}

// ---------------------------------------------------------------- reception

/**
 * Reception coverage (Echo + Ollie).
 *
 * Either a cost saving (existing receptionist spend that AI/hybrid coverage removes part of)
 * or a capacity gain (owner hours back). Never both for the same hours.
 */
export function calcReception(
  inputs: FinancialInputs,
  profile: ScenarioAssumptions["profile"] = "base",
): OpportunityResult {
  const r = baseResult("reception", "Reception and enquiry handling", "echo");
  const mult = profileMultiplier(profile);
  const cashFromStaff = (inputs.receptionistCostMonthly ?? 0) * 0.35 * mult; // partial takeover, not full replacement
  const ownerHours = (inputs.receptionistHoursWeekly ?? 0) * 4.33;
  const hourly = inputs.receptionistHourlyCost ?? inputs.hourlyLaborCost ?? 0;
  const capacityValue = ownerHours * hourly * 0.5 * mult; // half the hours realistically redeployable
  if (cashFromStaff === 0 && capacityValue === 0) {
    r.warnings.push("No reception cost or hours provided.");
    return r;
  }
  r.cashMonthly = round2(cashFromStaff);
  r.capacityHoursMonthly = round2(ownerHours * 0.5 * mult);
  r.grossMonthly = round2(cashFromStaff + capacityValue);
  r.netMonthly = r.grossMonthly;
  r.profitMonthly = round2(cashFromStaff + (isOverCapacity(inputs) ? capacityValue : 0));
  r.inputs = { staffSaving: round2(cashFromStaff), capacityValue: round2(capacityValue), hoursWeekly: ownerHours };
  r.assumptions.push("Hybrid model: AI covers overflow/after-hours; humans keep complex conversations. Only 35% of staff cost is assumed recoverable.");
  r.warnings.push("Replacing a receptionist entirely is not assumed.");
  return r;
}

// ---------------------------------------------------------------- marketing / acquisition

/**
 * Acquisition efficiency (Spark + Scout).
 *
 * If CAC and margin per customer are known: better targeting reduces CAC by a relative
 * factor; profit = customers x CAC saving. If marketing spend + CAC: extra customers
 * from same spend = spend x improvement / CAC.
 */
export function calcAcquisition(
  inputs: FinancialInputs,
  profile: ScenarioAssumptions["profile"] = "base",
): OpportunityResult {
  const r = baseResult("acquisition", "Customer acquisition efficiency", "spark");
  const spend = inputs.marketingSpendMonthly ?? 0;
  const cac = inputs.customerAcquisitionCost ?? 0;
  const value = inputs.averageTransactionValue ?? inputs.averageDealValue;
  const customers = inputs.monthlyCustomers ?? (spend && cac ? spend / cac : 0);
  if (!cac || !customers) {
    r.warnings.push("Needs customer acquisition cost and customer volume (or spend).");
    return r;
  }
  const mult = profileMultiplier(profile);
  const relativeCacReduction = 0.1 * mult; // conservative
  const saving = customers * cac * clamp01(relativeCacReduction);
  const margin = effectiveMargin(inputs, r);
  // CAC savings are cash when you actually spend on acquisition (or a CAC is being paid).
  r.cashMonthly = round2(saving);
  r.profitMonthly = round2(saving);
  r.netMonthly = round2(value && margin !== null ? applyCapacityCap(inputs, customers * relativeCacReduction, r) * value * margin : saving);
  r.grossMonthly = round2(Math.max(r.netMonthly, saving));
  r.inputs = { spend, cac, customers, relativeCacReduction: round2(relativeCacReduction) };
  r.assumptions.push(`Assumes ${Math.round(relativeCacReduction * 100)}% relative CAC improvement from better targeting and follow-up.`);
  return r;
}

// ---------------------------------------------------------------- lead gen

/**
 * Outbound lead generation (Scout).
 * additionalDeals = meetings x closeRate; profit = deals x dealValue x margin.
 */
export function calcLeadGeneration(
  inputs: FinancialInputs,
  profile: ScenarioAssumptions["profile"] = "base",
): OpportunityResult {
  const r = baseResult("lead_generation", "Qualified lead generation", "scout");
  const meetings = inputs.outboundMeetingsPerMonth ?? 0;
  const close = clamp01(inputs.outboundCloseRate ?? 0.2);
  const deal = inputs.averageDealValue;
  if (!meetings || !deal) {
    r.warnings.push("Needs outbound meetings per month and average deal value.");
    return r;
  }
  const mult = profileMultiplier(profile);
  const deals = meetings * close * mult;
  const margin = effectiveMargin(inputs, r);
  r.grossMonthly = round2(deals * deal);
  r.profitMonthly = margin === null ? 0 : round2(deals * deal * margin);
  r.netMonthly = round2(applyCapacityCap(inputs, deals, r) * deal);
  r.inputs = { meetings, closeRate: close, deals: round2(deals) };
  r.assumptions.push("Only counts meetings you can actually deliver with current sales capacity.");
  return r;
}

// ---------------------------------------------------------------- unified scenario

export interface ScenarioOpportunity {
  id: string;
  specialist: OpportunityResult["specialist"];
  title: string;
  enabled: boolean;
  /** Priority share 0..1 when adoption is limited. */
  weight?: number;
}

/**
 * Combine opportunities without double counting.
 *
 * Rules:
 *  - Capacity ceiling: total additional appointments/customers cannot exceed spare capacity;
 *    overflow is trimmed proportionally and warned.
 *  - Shared funnel: web conversion and acquisition both add customers to the same capacity.
 *  - Retention vs acquisition: not modelled together (retention is not an acquisition gain).
 *  - Capacity value counts as profit only when over capacity or explicitly requested.
 */
export function buildScenario(
  opportunities: OpportunityResult[],
  inputs: FinancialInputs,
  assumptions: ScenarioAssumptions,
): ScenarioResult {
  const adoption = clamp01(assumptions.adoption);
  const mult = profileMultiplier(assumptions.profile);
  const applied = opportunities.map((o) => {
    const scale = adoption * mult;
    return {
      ...o,
      netMonthly: round2(o.netMonthly * scale),
      profitMonthly: round2(o.profitMonthly * scale),
      cashMonthly: round2(o.cashMonthly * scale),
      capacityHoursMonthly: round2(o.capacityHoursMonthly * scale),
      grossMonthly: round2(o.grossMonthly * scale),
    };
  });

  // Capacity constraint across revenue-generating opportunities.
  const revenueOpps = applied.filter((o) => o.netMonthly > 0 && o.profitMonthly > 0 && o.specialist !== "ollie");
  let capacityWarning: string | null = null;
  if (inputs.appointmentCapacityMonthly !== undefined && inputs.currentAppointmentsMonthly !== undefined && inputs.averageTransactionValue) {
    const spare = Math.max(0, inputs.appointmentCapacityMonthly - inputs.currentAppointmentsMonthly);
    const totalExtra = revenueOpps.reduce((s, o) => s + o.netMonthly / (inputs.averageTransactionValue ?? 1), 0);
    if (totalExtra > spare && totalExtra > 0) {
      const factor = spare / totalExtra;
      for (const o of revenueOpps) {
        o.netMonthly = round2(o.netMonthly * factor);
        o.profitMonthly = round2(o.profitMonthly * factor);
      }
      capacityWarning = `Combined demand (${Math.round(totalExtra)}) exceeds spare capacity (${Math.round(spare)}); revenue trimmed to capacity.`;
    }
  }

  const tots = applied.reduce(
    (acc, o) => {
      acc.grossMonthly += o.grossMonthly;
      acc.netMonthly += o.netMonthly;
      acc.profitMonthly += o.profitMonthly;
      acc.cashMonthly += o.cashMonthly;
      acc.capacityHoursMonthly += o.capacityHoursMonthly;
      return acc;
    },
    { grossMonthly: 0, netMonthly: 0, profitMonthly: 0, cashMonthly: 0, capacityHoursMonthly: 0 },
  );

  const implementationCost = inputs.implementationCost ?? 0;
  const recurring = inputs.recurringCostMonthly ?? 0;
  const capacityAsProfit = assumptions.countCapacityAsProfit || isOverCapacity(inputs);
  const profitMonthly = round2(tots.profitMonthly);
  const netProfitFirstYear = round2(profitMonthly * assumptions.horizonMonths - implementationCost - recurring * assumptions.horizonMonths);
  const roiPercent = implementationCost > 0 ? round2((netProfitFirstYear / implementationCost) * 100) : null;
  const monthlyNet = profitMonthly - recurring;
  const paybackMonths = monthlyNet > 0 ? round2(implementationCost / monthlyNet) : null;

  const warnings: string[] = [];
  if (capacityWarning) warnings.push(capacityWarning);
  if (!capacityAsProfit && tots.capacityHoursMonthly > 0) {
    warnings.push(`${Math.round(tots.capacityHoursMonthly)} h/month of freed capacity is not counted as profit until you choose how to redeploy it.`);
  }
  if (inputs.grossMargin === undefined && inputs.contributionMargin === undefined) {
    warnings.push("No margin provided: revenue figures are not profit.");
  }
  warnings.push("These are scenarios, not promises. They depend on the assumptions shown and on execution.");

  return {
    currency: inputs.currency,
    profile: assumptions.profile,
    adoption,
    horizonMonths: assumptions.horizonMonths,
    opportunities: applied,
    totals: {
      grossMonthly: round2(tots.grossMonthly),
      netMonthly: round2(tots.netMonthly),
      profitMonthly,
      cashMonthly: round2(tots.cashMonthly),
      capacityHoursMonthly: round2(tots.capacityHoursMonthly),
      implementationCost: round2(implementationCost),
      recurringCostMonthly: round2(recurring),
      netProfitFirstYear,
      roiPercent,
      paybackMonths,
    },
    warnings,
    assumptions: [
      `Adoption ${Math.round(adoption * 100)}%, ${assumptions.profile} profile, ${assumptions.horizonMonths}-month horizon.`,
      "Revenue opportunities are capped by appointment capacity when known.",
      "Freed time is only credited as profit when the business is over capacity.",
    ],
  };
}

/** Compute every specialist opportunity for given inputs and profile. */
export function computeAllOpportunities(inputs: FinancialInputs, profile: ScenarioAssumptions["profile"] = "base"): OpportunityResult[] {
  return [
    calcAutomation(inputs.adminTasks ?? [], inputs, profile),
    calcWebConversion(inputs, profile),
    calcMissedEnquiries(inputs, profile),
    calcReception(inputs, profile),
    calcAcquisition(inputs, profile),
    calcLeadGeneration(inputs, profile),
  ].filter((o) => o.grossMonthly > 0 || o.capacityHoursMonthly > 0 || o.warnings.length < 2);
}
