import { describe, expect, it } from "vitest";
import {
  buildScenario,
  calcAcquisition,
  calcAutomation,
  calcLeadGeneration,
  calcMissedEnquiries,
  calcReception,
  calcWebConversion,
  computeAllOpportunities,
  formatMoney,
  isOverCapacity,
  isValidCurrency,
} from "../src/finance/engine";
import type { AdminTask, FinancialInputs } from "../src/domain/types";

const task = (over: Partial<AdminTask>): AdminTask => ({
  id: "t1",
  name: "Invoice entry",
  frequencyPerMonth: 100,
  minutesPerExecution: 6,
  employeesInvolved: 1,
  hourlyCost: 30,
  automationFeasibility: 0.9,
  implementation: "low",
  ...over,
});

const inputs = (over: Partial<FinancialInputs> = {}): FinancialInputs => ({ currency: "EUR", ...over });

describe("currency", () => {
  it("validates ISO codes", () => {
    expect(isValidCurrency("EUR")).toBe(true);
    expect(isValidCurrency("eur")).toBe(false);
    expect(isValidCurrency("EU")).toBe(false);
  });
  it("formats without converting", () => {
    expect(formatMoney(1234.5, "EUR")).toMatch(/1,235|1\.235|1 235/);
    const fallback = formatMoney(1234.5, "XYZ").replace(/\u00a0|\u202f/g, " ");
    expect(fallback).toBe("XYZ 1,235");
  });
});

describe("automation", () => {
  it("computes minutes, cost and feasible savings", () => {
    const r = calcAutomation([task({})], inputs({ hourlyLaborCost: 30, weeklyWorkingHours: 55 }));
    // 100 exec * 6 min = 600 min = 10h; cost 300; feasibility .9 * share .8 = .72 -> 216 saved
    expect(r.inputs.minutesMonthly).toBe(600);
    expect(r.inputs.laborCostMonthly).toBe(300);
    expect(r.grossMonthly).toBeCloseTo(216, 1);
    expect(r.capacityHoursMonthly).toBeCloseTo(9, 1);
    expect(r.cashMonthly).toBeCloseTo(216, 1); // over capacity due to 55h weeks
  });

  it("keeps savings as capacity when there is spare capacity", () => {
    const r = calcAutomation([task({})], inputs({ hourlyLaborCost: 30, weeklyWorkingHours: 30 }));
    expect(r.cashMonthly).toBe(0);
    expect(r.warnings.join(" ")).toMatch(/capacity, not cash/);
  });

  it("applies oversight share", () => {
    const a = calcAutomation([task({ requiresHumanOversight: true })], inputs({ hourlyLaborCost: 30 }));
    const b = calcAutomation([task({ requiresHumanOversight: false })], inputs({ hourlyLaborCost: 30 }));
    expect(a.grossMonthly).toBeLessThan(b.grossMonthly);
  });

  it("handles empty inventory", () => {
    const r = calcAutomation([], inputs({}));
    expect(r.grossMonthly).toBe(0);
    expect(r.warnings.length).toBeGreaterThan(0);
  });
});

describe("web conversion", () => {
  it("computes additional revenue and profit from margin", () => {
    const r = calcWebConversion(
      inputs({ monthlyVisitors: 10000, currentConversionRate: 0.02, averageTransactionValue: 150, grossMargin: 0.4 }),
      "base",
      { relativeLift: 0.2 },
    );
    // extra customers = 10000 * .02 * .2 = 40; revenue 6000; profit 2400
    expect(r.inputs.additionalCustomers).toBe(40);
    expect(r.grossMonthly).toBe(6000);
    expect(r.profitMonthly).toBe(2400);
  });

  it("warns without margin", () => {
    const r = calcWebConversion(inputs({ monthlyVisitors: 1000, currentConversionRate: 0.02, averageTransactionValue: 100 }));
    expect(r.warnings.join(" ")).toMatch(/margin/i);
    // Unknown margin must never turn revenue into profit.
    expect(r.grossMonthly).toBeGreaterThan(0);
    expect(r.profitMonthly).toBe(0);
  });

  it("warns when capacity is limited", () => {
    const r = calcWebConversion(
      inputs({
        monthlyVisitors: 100000,
        currentConversionRate: 0.02,
        averageTransactionValue: 200,
        appointmentCapacityMonthly: 500,
        currentAppointmentsMonthly: 480,
      }),
    );
    expect(r.warnings.join(" ")).toMatch(/Capacity/);
  });
});

describe("missed enquiries", () => {
  it("recovers a share of missed enquiries", () => {
    const r = calcMissedEnquiries(inputs({ missedCallsPerMonth: 60, averageTransactionValue: 500, closeRate: 0.5, grossMargin: 0.5 }));
    // 60 * .5 recovered = 30; won 15; revenue 7500; profit 3750
    expect(r.inputs.recovered).toBe(30);
    expect(r.grossMonthly).toBe(7500);
    expect(r.profitMonthly).toBe(3750);
  });
});

describe("reception", () => {
  it("never assumes full receptionist replacement", () => {
    const r = calcReception(inputs({ receptionistCostMonthly: 3000 }));
    expect(r.cashMonthly).toBeLessThan(3000);
    expect(r.warnings.join(" ")).toMatch(/not assumed/i);
  });
});

describe("acquisition", () => {
  it("computes CAC improvement savings", () => {
    const r = calcAcquisition(inputs({ customerAcquisitionCost: 100, monthlyCustomers: 20 }));
    expect(r.inputs.customers).toBe(20);
    expect(r.cashMonthly).toBeCloseTo(200, 1); // 20*100*.1
  });
});

describe("lead generation", () => {
  it("computes deals from meetings", () => {
    const r = calcLeadGeneration(inputs({ outboundMeetingsPerMonth: 10, outboundCloseRate: 0.2, averageDealValue: 5000, grossMargin: 0.3 }));
    expect(r.inputs.deals).toBe(2);
    expect(r.grossMonthly).toBe(10000);
    expect(r.profitMonthly).toBe(3000);
  });
});

describe("capacity", () => {
  it("detects over-capacity", () => {
    expect(isOverCapacity(inputs({ appointmentCapacityMonthly: 100, currentAppointmentsMonthly: 95 }))).toBe(true);
    expect(isOverCapacity(inputs({ weeklyWorkingHours: 60 }))).toBe(true);
    expect(isOverCapacity(inputs({ appointmentCapacityMonthly: 100, currentAppointmentsMonthly: 10, weeklyWorkingHours: 30 }))).toBe(false);
  });
});

describe("unified scenario", () => {
  const baseInputs = inputs({
    monthlyVisitors: 5000,
    currentConversionRate: 0.02,
    averageTransactionValue: 200,
    grossMargin: 0.4,
    missedCallsPerMonth: 20,
    closeRate: 0.5,
    appointmentCapacityMonthly: 400,
    currentAppointmentsMonthly: 100,
    implementationCost: 5000,
    recurringCostMonthly: 200,
    adminTasks: [task({})],
    hourlyLaborCost: 30,
  });

  it("is deterministic", () => {
    const a = buildScenario(computeAllOpportunities(baseInputs), baseInputs, { adoption: 0.7, horizonMonths: 12, profile: "base", countCapacityAsProfit: false });
    const b = buildScenario(computeAllOpportunities(baseInputs), baseInputs, { adoption: 0.7, horizonMonths: 12, profile: "base", countCapacityAsProfit: false });
    expect(a).toEqual(b);
  });

  it("scales with adoption", () => {
    const opps = computeAllOpportunities(baseInputs);
    const low = buildScenario(opps, baseInputs, { adoption: 0.3, horizonMonths: 12, profile: "base", countCapacityAsProfit: false });
    const high = buildScenario(opps, baseInputs, { adoption: 0.9, horizonMonths: 12, profile: "base", countCapacityAsProfit: false });
    expect(high.totals.profitMonthly).toBeGreaterThan(low.totals.profitMonthly);
  });

  it("conservative < base < optimistic", () => {
    const opps = computeAllOpportunities(baseInputs);
    const mk = (profile: "conservative" | "base" | "optimistic") =>
      buildScenario(opps, baseInputs, { adoption: 1, horizonMonths: 12, profile, countCapacityAsProfit: false });
    expect(mk("conservative").totals.profitMonthly).toBeLessThan(mk("base").totals.profitMonthly);
    expect(mk("base").totals.profitMonthly).toBeLessThan(mk("optimistic").totals.profitMonthly);
  });

  it("trims combined demand to spare capacity exactly once", () => {
    const tight = inputs({
      ...baseInputs,
      appointmentCapacityMonthly: 110,
      currentAppointmentsMonthly: 100,
    });
    const s = buildScenario(computeAllOpportunities(tight), tight, { adoption: 1, horizonMonths: 12, profile: "base", countCapacityAsProfit: false });
    expect(s.warnings.join(" ")).toMatch(/spare capacity|exceeds spare/i);
  });

  it("cross-fluffy: two customer-generating opportunities never exceed spare capacity together", () => {
    // Web conversion and acquisition both add customers through the same funnel.
    const shared = inputs({
      monthlyVisitors: 20000,
      currentConversionRate: 0.02,
      averageTransactionValue: 500,
      grossMargin: 0.5,
      customerAcquisitionCost: 200,
      monthlyCustomers: 30,
      closeRate: 0.5,
      appointmentCapacityMonthly: 105,
      currentAppointmentsMonthly: 100,
    });
    const opps = computeAllOpportunities(shared);
    const uncappedCustomers =
      (opps.find((o) => o.id === "web_conversion")?.inputs.additionalCustomers as number ?? 0) +
      (opps.find((o) => o.id === "acquisition")?.inputs.customers as number ?? 0) * 0.1;
    expect(uncappedCustomers).toBeGreaterThan(5); // both genuinely want more than the 5 spare slots
    const s = buildScenario(opps, shared, { adoption: 1, horizonMonths: 12, profile: "base", countCapacityAsProfit: false });
    const revenueOpps = s.opportunities.filter((o) => o.netMonthly > 0 && o.specialist !== "ollie");
    const extraCustomers = revenueOpps.reduce((sum, o) => sum + o.netMonthly / 500, 0);
    expect(extraCustomers).toBeLessThanOrEqual(5 + 0.001);
  });

  it("cross-fluffy: capacity hours are not also counted as cash", () => {
    const spare = inputs({
      adminTasks: [task({})],
      hourlyLaborCost: 30,
      weeklyWorkingHours: 25, // spare capacity
      missedCallsPerMonth: 10,
      averageTransactionValue: 100,
      closeRate: 0.5,
    });
    const s = buildScenario(computeAllOpportunities(spare), spare, { adoption: 1, horizonMonths: 12, profile: "base", countCapacityAsProfit: false });
    const automation = s.opportunities.find((o) => o.id === "automation");
    expect(automation?.capacityHoursMonthly).toBeGreaterThan(0);
    expect(automation?.cashMonthly).toBe(0);
    expect(s.warnings.join(" ")).toMatch(/capacity is not counted as profit/i);
  });

  it("computes ROI and payback only with implementation cost", () => {
    const s = buildScenario(computeAllOpportunities(baseInputs), baseInputs, { adoption: 0.8, horizonMonths: 12, profile: "base", countCapacityAsProfit: false });
    expect(s.totals.roiPercent).not.toBeNull();
    const noCost = buildScenario(computeAllOpportunities({ ...baseInputs, implementationCost: 0 }), { ...baseInputs, implementationCost: 0 }, { adoption: 0.8, horizonMonths: 12, profile: "base", countCapacityAsProfit: false });
    expect(noCost.totals.roiPercent).toBeNull();
  });

  it("zero inputs produce zero, not NaN", () => {
    const zero = inputs({});
    const s = buildScenario(computeAllOpportunities(zero), zero, { adoption: 1, horizonMonths: 12, profile: "base", countCapacityAsProfit: false });
    expect(Number.isNaN(s.totals.profitMonthly)).toBe(false);
    expect(s.totals.profitMonthly).toBe(0);
    expect(s.totals.paybackMonths).toBeNull();
  });
});
