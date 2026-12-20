/**
 * Discovery questionnaire generation.
 *
 * Deterministic pass: derive questions from gaps in the research record and from
 * the business model (so a clinic, a plumber and a shop each get relevant ones).
 * AI pass (optional): personalised follow-ups based on findings.
 * Questions already answered are never re-asked.
 */

import type { BusinessIntelligence } from "../domain/types";

export interface GeneratedQuestion {
  key: string;
  section: string;
  question: string;
  why: string;
  inputType: "number" | "currency" | "percent" | "text" | "select" | "multiselect" | "boolean";
  options?: { value: string; label: string }[];
  priority: number;
  financialKey?: string;
}

const q = (
  key: string,
  section: string,
  question: string,
  why: string,
  inputType: GeneratedQuestion["inputType"],
  priority: number,
  extra: Partial<GeneratedQuestion> = {},
): GeneratedQuestion => ({ key, section, question, why, inputType, priority, ...extra });

/** Core financial questions every business gets. */
const CORE: GeneratedQuestion[] = [
  q("objective", "goals", "What do you most want from the business in the next 12 months?", "Sets what we optimise for; growth is not every owner's goal.", "multiselect", 100, {
    options: [
      { value: "customers", label: "More customers" },
      { value: "revenue", label: "More revenue" },
      { value: "profit", label: "Higher profitability" },
      { value: "time", label: "More free time" },
      { value: "less_admin", label: "Less administrative work" },
      { value: "costs", label: "Lower costs" },
      { value: "service", label: "Better customer service" },
      { value: "missed", label: "Fewer missed enquiries" },
      { value: "stress", label: "Less operational stress" },
      { value: "scale", label: "More predictable operations" },
      { value: "scalability", label: "Improved scalability" },
    ],
  }),
  q("monthly_revenue", "money", "Roughly what is your monthly revenue?", "Anchors every financial estimate; ranges accepted.", "currency", 95, { financialKey: "monthlyRevenue" }),
  q("gross_margin", "money", "What gross margin do you earn on an average sale?", "Turns revenue into profit instead of inflated numbers.", "percent", 94, { financialKey: "grossMargin" }),
  q("average_transaction_value", "money", "What is an average customer worth (one job/order/deal)?", "Required to value extra enquiries and conversions.", "currency", 93, { financialKey: "averageTransactionValue" }),
  q("monthly_enquiries", "communication", "How many enquiries (calls, forms, messages) do you get per month?", "Baseline for missed-enquiry and conversion models.", "number", 92, { financialKey: "monthlyEnquiries" }),
  q("monthly_customers", "money", "How many customers do you serve per month?", "Baseline for acquisition efficiency.", "number", 91, { financialKey: "monthlyCustomers" }),
  q("close_rate", "sales", "Out of 10 enquiries, how many turn into paying customers?", "Required for every revenue estimate from enquiries.", "percent", 90, { financialKey: "closeRate" }),
  q("hourly_labor_cost", "operations", "What is an hour of your (or your staff's) time worth internally?", "Prices freed time honestly.", "currency", 85, { financialKey: "hourlyLaborCost" }),
  q("weekly_working_hours", "operations", "How many hours do you work in a typical week?", "Detects over-capacity so freed time can count as real value.", "number", 80, { financialKey: "weeklyWorkingHours" }),
  q("staff_count", "operations", "How many people work in the business, including you?", "Capacity and automation context.", "number", 70, { financialKey: "staffCount" }),
  q("implementation_budget", "money", "If we implement improvements, what is a realistic one-time budget?", "Keeps recommendations implementable; ROI needs it.", "currency", 60, { financialKey: "implementationCost" }),
  q("recurring_budget", "money", "What monthly budget could you carry for tools/ongoing management?", "Sizes recurring costs in the ROI.", "currency", 55, { financialKey: "recurringCostMonthly" }),
];

function websiteQuestions(bi: BusinessIntelligence): GeneratedQuestion[] {
  const out: GeneratedQuestion[] = [];
  const w = bi.website;
  if (!w) out.push(q("has_website", "web", "Do you have a website?", "Determines whether we improve one or recommend a first one.", "boolean", 88));
  if (w && w.reachable) {
    out.push(q("monthly_visitors", "web", "Roughly how many people visit your website per month?", "Conversion improvement needs current traffic.", "number", 89, { financialKey: "monthlyVisitors" }));
    out.push(q("current_conversion_rate", "web", "Out of your visitors, what share contacts you or buys?", "Measures the conversion gap directly.", "percent", 88, { financialKey: "currentConversionRate" }));
    if (!w.forms?.hasContactForm) out.push(q("contact_form_intent", "web", "Would you want visitors to contact or book you directly from the site?", "A site without a way to reach you is a conversion gap.", "boolean", 75));
  }
  if (w && !w.reachable) out.push(q("website_state", "web", "Your website could not be reached. Is it down, moved, or should we work with a different address?", "Distinguishes a broken site from a wrong URL.", "text", 85));
  return out;
}

function communicationQuestions(bi: BusinessIntelligence): GeneratedQuestion[] {
  return [
    q("who_answers", "communication", "Who answers incoming calls and messages today?", "Reception is central to the Echo assessment.", "select", 87, {
      options: [
        { value: "owner", label: "The owner" },
        { value: "staff", label: "Employees" },
        { value: "receptionist", label: "Dedicated receptionist" },
        { value: "external", label: "External reception service" },
        { value: "ai", label: "Existing AI system" },
        { value: "nobody", label: "Nobody consistently" },
      ],
    }),
    q("missed_calls", "communication", "How many calls or enquiries do you miss in a typical month?", "Missed enquiries are often the fastest recoverable revenue.", "number", 86, { financialKey: "missedCallsPerMonth" }),
    q("response_time", "communication", "How quickly do you usually respond to a new enquiry?", "Speed-to-lead strongly affects conversion.", "select", 75, {
      options: [
        { value: "minutes", label: "Within minutes" },
        { value: "hours", label: "Within hours" },
        { value: "day", label: "Within a day" },
        { value: "slow", label: "Slower" },
      ],
    }),
    q("receptionist_cost", "communication", "What do you pay monthly for reception/answering, if anything?", "Distinguishes cost savings from capacity gains.", "currency", 65, { financialKey: "receptionistCostMonthly" }),
    q("after_hours", "communication", "Do customers need to reach you outside opening hours?", "Drives after-hours coverage recommendations.", "boolean", 60),
    ...(bi.maps?.found ? [] : [q("offers_phone", "communication", "Is phone the main way customers reach you?", "We could not verify a Google Business Profile; contact channels matter more.", "boolean", 58)]),
  ];
}

function capacityQuestions(bi: BusinessIntelligence): GeneratedQuestion[] {
  const out = [
    q("appointment_capacity", "capacity", "How many jobs/appointments could you handle per month at full capacity?", "Prevents recommending demand you cannot serve.", "number", 72, { financialKey: "appointmentCapacityMonthly" }),
    q("current_appointments", "capacity", "How many do you actually handle now?", "Shows how much spare capacity exists.", "number", 71, { financialKey: "currentAppointmentsMonthly" }),
  ];
  if (bi.website?.forms?.hasBooking) out.push(q("booking_owner", "capacity", "Who manages bookings and appointments?", "Booking tooling only helps if the process behind it is covered.", "text", 50));
  return out;
}

function marketingQuestions(bi: BusinessIntelligence): GeneratedQuestion[] {
  return [
    q("marketing_spend", "marketing", "What do you spend on marketing per month?", "Acquisition efficiency needs current spend.", "currency", 80, { financialKey: "marketingSpendMonthly" }),
    q("customer_acquisition_cost", "marketing", "Do you know what it costs to win one customer?", "If known, we model CAC improvements precisely.", "currency", 70, { financialKey: "customerAcquisitionCost" }),
    q("lead_generation_fit", "sales", "Do you want more inbound leads, outbound sales, or neither?", "Scout recommendations must fit the business model.", "select", 68, {
      options: [
        { value: "inbound", label: "More inbound leads" },
        { value: "outbound", label: "Outbound sales" },
        { value: "partners", label: "Partnerships / referrals" },
        { value: "neither", label: "Neither - focus elsewhere" },
      ],
    }),
    ...(bi.maps?.found ? [] : [q("google_profile", "visibility", "Do you have a Google Business Profile (the listing on Google Maps)?", "Local visibility depends on it and we could not verify one.", "boolean", 78)]),
  ];
}

function automationQuestions(): GeneratedQuestion[] {
  return [
    q("admin_hours_weekly", "operations", "How many hours per week go to administration (invoices, quotes, email, data entry)?", "Sizes the Ollie automation opportunity.", "number", 84, { financialKey: "admin_hours_weekly" }),
    q("admin_tools", "operations", "Which tools run your admin today?", "We check whether integrating beats replacing.", "text", 55),
    q("biggest_manual_task", "operations", "What is the most repetitive manual task in your business?", "Turns the automation model into a concrete task.", "text", 74),
  ];
}

/** Generate the deterministic question set for an audit. */
export function generateQuestions(bi: BusinessIntelligence, existingAnswers: Record<string, unknown> = {}): GeneratedQuestion[] {
  const all = [...CORE, ...websiteQuestions(bi), ...communicationQuestions(bi), ...capacityQuestions(bi), ...marketingQuestions(bi), ...automationQuestions()];
  // never re-ask something already answered
  return all.filter((x) => existingAnswers[x.key] === undefined || existingAnswers[x.key] === null);
}

/** Convert owner answers into financial inputs (numbers where possible). */
export function answersToFinancialInputs(answers: Record<string, unknown>, currency: string): Record<string, unknown> {
  const out: Record<string, unknown> = { currency };
  const map: Record<string, string> = {
    monthly_revenue: "monthlyRevenue",
    average_transaction_value: "averageTransactionValue",
    monthly_enquiries: "monthlyEnquiries",
    monthly_customers: "monthlyCustomers",
    hourly_labor_cost: "hourlyLaborCost",
    weekly_working_hours: "weeklyWorkingHours",
    staff_count: "staffCount",
    implementation_budget: "implementationCost",
    recurring_budget: "recurringCostMonthly",
    monthly_visitors: "monthlyVisitors",
    missed_calls: "missedCallsPerMonth",
    receptionist_cost: "receptionistCostMonthly",
    appointment_capacity: "appointmentCapacityMonthly",
    current_appointments: "currentAppointmentsMonthly",
    marketing_spend: "marketingSpendMonthly",
    customer_acquisition_cost: "customerAcquisitionCost",
  };
  for (const [qk, fk] of Object.entries(map)) {
    const v = answers[qk];
    const cleaned = typeof v === "string" ? v.replace(/[^\d.,-]/g, "").replace(",", ".") : v;
    const n = typeof v === "number" ? v : cleaned === "" || cleaned === undefined || cleaned === null ? NaN : Number(cleaned);
    if (Number.isFinite(n)) out[fk] = n;
  }
  const pct = (v: unknown): number | undefined => {
    if (typeof v === "string") {
      // "4/10" or "4 out of 10" is a fraction of ten, not the number 4.1.
      const fraction = v.match(/^\s*(\d+(?:[.,]\d+)?)\s*(?:\/|out of)\s*(\d+(?:[.,]\d+)?)\s*$/i);
      if (fraction) {
        const num = Number(fraction[1].replace(",", "."));
        const den = Number(fraction[2].replace(",", "."));
        if (Number.isFinite(num) && Number.isFinite(den) && den > 0) return Math.min(1, num / den);
      }
    }
    const cleaned = typeof v === "string" ? v.replace(/[^\d.,-]/g, "").replace(",", ".") : v;
    const n = typeof v === "number" ? v : cleaned === "" || cleaned === undefined || cleaned === null ? NaN : Number(cleaned);
    if (!Number.isFinite(n)) return undefined;
    return n > 1 ? n / 100 : n;
  };
  const margin = pct(answers.gross_margin);
  if (margin !== undefined) out.grossMargin = margin;
  const conv = pct(answers.current_conversion_rate);
  if (conv !== undefined) out.currentConversionRate = conv;
  const close = pct(answers.close_rate);
  if (close !== undefined) out.closeRate = close;
  // admin hours -> a single aggregate task
  const adminHours = Number(answers.admin_hours_weekly);
  if (Number.isFinite(adminHours) && adminHours > 0) {
    out.adminTasks = [
      {
        id: "admin-aggregate",
        name: String(answers.biggest_manual_task ?? "Administration"),
        frequencyPerMonth: Math.round(adminHours * 4.33),
        minutesPerExecution: 60,
        employeesInvolved: 1,
        hourlyCost: Number(out.hourlyLaborCost ?? 0),
        automationFeasibility: 0.6,
        implementation: "medium",
      },
    ];
  }
  return out;
}
