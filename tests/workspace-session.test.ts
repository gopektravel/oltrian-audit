import { describe, expect, it } from "vitest";
import {
  allowedOperatorEmails,
  isAuditOperator,
  signWorkspaceSession,
  verifyWorkspaceSession,
  type WorkspaceSession,
} from "../src/lib/workspace-session";

const SECRET = "test-secret";
const session = (over: Partial<WorkspaceSession> = {}): WorkspaceSession => ({
  jti: "j1",
  userId: "u1",
  role: "founder",
  permissions: [],
  issuedAt: Date.now(),
  expiresAt: Date.now() + 3_600_000,
  displayName: "Jesse",
  email: "jesse@oltrian.com",
  ...over,
});

describe("workspace session SSO", () => {
  it("round-trips a signed session", async () => {
    const token = await signWorkspaceSession(session(), SECRET);
    const v = await verifyWorkspaceSession(token, SECRET);
    expect(v?.email).toBe("jesse@oltrian.com");
    expect(v?.role).toBe("founder");
  });
  it("rejects a forged signature, a tampered payload, a wrong secret and garbage", async () => {
    const token = await signWorkspaceSession(session(), SECRET);
    const [payload, sig] = token.split(".");
    expect(await verifyWorkspaceSession(`${payload}.${sig.slice(0, -2)}AA`, SECRET)).toBeNull();
    expect(await verifyWorkspaceSession(`${payload}x.${sig}`, SECRET)).toBeNull();
    expect(await verifyWorkspaceSession(token, "other-secret")).toBeNull();
    expect(await verifyWorkspaceSession("not-a-token", SECRET)).toBeNull();
    expect(await verifyWorkspaceSession(token, undefined)).toBeNull();
  });
  it("rejects expired sessions using the injected clock", async () => {
    const token = await signWorkspaceSession(session({ expiresAt: 1000 }), SECRET);
    expect(await verifyWorkspaceSession(token, SECRET, 500)).not.toBeNull();
    expect(await verifyWorkspaceSession(token, SECRET, 1001)).toBeNull();
  });
  it("only allows Jesse by default, and only founder/admin roles", () => {
    expect(allowedOperatorEmails("")).toEqual(["jesse@oltrian.com"]);
    expect(isAuditOperator(session())).toBe(true);
    expect(isAuditOperator(session({ email: "other@oltrian.com" }))).toBe(false);
    expect(isAuditOperator(session({ role: "sales" }))).toBe(false);
    expect(isAuditOperator(session({ role: "member" }))).toBe(false);
    expect(isAuditOperator(session({ role: "admin" }))).toBe(true);
    expect(isAuditOperator(null)).toBe(false);
  });
  it("supports granting more operators without code changes", () => {
    const allowed = allowedOperatorEmails("jesse@oltrian.com, ops@oltrian.com");
    expect(isAuditOperator(session({ email: "ops@oltrian.com" }), allowed)).toBe(true);
  });
});
