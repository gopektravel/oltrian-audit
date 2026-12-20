import { describe, expect, it } from "vitest";
import { toCustomerReport } from "../src/report/customer";
import type { ReportDocument } from "../src/report/document";
import { shareIsActive } from "../src/lib/share";
import { safeNextPath } from "../src/lib/nav";
import { isRequestSafe } from "../src/research/net/browser-guard";
import { aiSubprocessEnv } from "../src/ai/provider";

const doc: ReportDocument = {
  schemaVersion: 1,
  generatedAt: "2026-12-17T00:00:00Z",
  auditId: "a1",
  business: { name: "Acme", website: "https://acme.be", language: "en", currency: "EUR" },
  executiveSummary: "Summary",
  objectives: ["customers"],
  strengths: ["s"],
  weaknesses: ["w"],
  digitalReadiness: { website: 70, visibility: 60, communication: 50, automation: 40 },
  specialists: {} as ReportDocument["specialists"],
  opportunities: [],
  synthesis: {
    dependencies: [],
    conflicts: [{ between: ["spark", "echo"], issue: "internal conflict text", resolution: "r" }],
    recommendedSpecialists: ["echo"],
    unnecessarySpecialists: [],
    sequencing: [],
  },
  finance: {
    inputsSummary: { monthlyRevenue: 999999, grossMargin: 0.5 },
    scenarios: [
      {
        currency: "EUR",
        profile: "base",
        adoption: 0.7,
        horizonMonths: 12,
        opportunities: [],
        totals: { grossMonthly: 1, netMonthly: 1, profitMonthly: 1, cashMonthly: 1, capacityHoursMonthly: 1, implementationCost: 1, recurringCostMonthly: 1, netProfitFirstYear: 1, roiPercent: 1, paybackMonths: 1 },
        warnings: [],
        assumptions: [],
      },
    ],
    assumptions: [],
    limitations: [],
  },
  questions: [{ key: "secret_q", question: "internal question", state: "answered", answer: "internal answer" }],
  swot: { strengths: [], weaknesses: [], opportunities: [], threats: [] },
  roadmap: [],
  evidence: [],
  limitations: [],
  review: { verdict: "pass", rounds: 1, objections: [{ severity: "low", issue: "internal objection", blocking: false }] },
};

describe("customer payload allowlist", () => {
  const customer = toCustomerReport(doc);
  const json = JSON.stringify(customer);

  it("redacts legacy specialist diagnostics and identifies missing assessments", () => {
    const spark = { summary: "Assessment failed: private stderr", strengths: [], weaknesses: [], actions: [], unknowns: [] };
    const result = toCustomerReport({ ...doc, specialists: { ...doc.specialists, spark } });
    expect(JSON.stringify(result)).not.toContain("private stderr");
    expect(result.specialists.spark.status).toBe("failed");
    expect(result.specialists.web.status).toBe("failed");
  });

  it("treats a specialist without a string summary as not assessed (no crash)", () => {
    const broken = { strengths: [], weaknesses: [], actions: [], unknowns: [] } as never;
    const result = toCustomerReport({ ...doc, specialists: { ...doc.specialists, web: broken } });
    expect(result.specialists.web.status).toBe("failed");
    expect(result.specialists.web.summary).toBe("This area still needs a manual review.");
  });

  it("drops internal data", () => {
    expect(json).not.toContain("internal answer");
    expect(json).not.toContain("internal objection");
    expect(json).not.toContain("999999");
    expect(json).not.toContain("secret_q");
  });

  it("keeps customer-relevant data", () => {
    expect(customer.executiveSummary).toBe("Summary");
    expect(customer.finance.scenarios.length).toBe(1);
    expect(customer.business.name).toBe("Acme");
  });
});

describe("share activity", () => {
  it("respects revocation and expiry", () => {
    expect(shareIsActive({ revoked_at: null, expires_at: null })).toBe(true);
    expect(shareIsActive({ revoked_at: "2026-01-01T00:00:00Z", expires_at: null })).toBe(false);
    expect(shareIsActive({ revoked_at: null, expires_at: "2020-01-01T00:00:00Z" })).toBe(false);
    expect(shareIsActive({ revoked_at: null, expires_at: "2099-01-01T00:00:00Z" })).toBe(true);
  });
});

describe("safeNextPath", () => {
  it("only allows same-site paths", () => {
    expect(safeNextPath("/audits/1")).toBe("/audits/1");
    expect(safeNextPath("//evil.com")).toBe("/audits");
    expect(safeNextPath("https://evil.com")).toBe("/audits");
    expect(safeNextPath("/\\evil")).toBe("/audits");
    expect(safeNextPath(null)).toBe("/audits");
  });
});

describe("browser SSRF guard", () => {
  it("blocks internal destinations and allows public ones", async () => {
    for (const u of ["http://localhost:3300/", "http://169.254.169.254/latest", "http://127.0.0.1/", "file:///etc/passwd", "http://10.0.0.1/", "http://[::1]/"]) {
      expect((await isRequestSafe(u)).safe, u).toBe(false);
    }
    expect((await isRequestSafe("https://example.com/")).safe).toBe(true);
  });
});

describe("AI subprocess environment", () => {
  it("withholds secrets", () => {
    const env = aiSubprocessEnv({ HOME: "/home/x", PATH: "/bin", AUDIT_OPERATOR_TOKEN: "secret", DATABASE_URL: "postgres://u:p@h/db", GOOGLE_PLACES_API_KEY: "k", AI_MODEL: "m" } as unknown as NodeJS.ProcessEnv);
    expect(env.AUDIT_OPERATOR_TOKEN).toBeUndefined();
    expect(env.DATABASE_URL).toBeUndefined();
    expect(env.GOOGLE_PLACES_API_KEY).toBeUndefined();
    expect(env.HOME).toBe("/home/x");
    expect(env.AI_MODEL).toBe("m");
  });
});
