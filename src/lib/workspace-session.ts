/**
 * OLTRIAN workspace session verification (single sign-on from app.oltrian.com).
 *
 * The main OLTRIAN application issues ONE signed session cookie (`oltrian_session`,
 * scoped to `.oltrian.com`) that every internal tool shares. AUDIT verifies it
 * server-side with the same HMAC scheme instead of asking the operator to log in
 * again:
 *
 *   token = base64url(JSON payload) "." base64url(HMAC-SHA256(payload, secret))
 *
 * This module is deliberately dependency-free (Web Crypto only) so the exact
 * same verifier runs in tests and in the Next.js server. Access is restricted:
 * a valid session is only an AUDIT operator when it is Jesse's account; other
 * workspace users are rejected until explicitly granted (see AUDIT_OPERATOR_EMAILS).
 */

export const WORKSPACE_SESSION_COOKIE = "oltrian_session";

export interface WorkspaceSession {
  jti: string;
  userId: string;
  role: "founder" | "admin" | "sales" | "member";
  permissions: string[];
  issuedAt: number;
  expiresAt: number;
  displayName: string;
  email: string;
  supabaseUserId?: string;
}

const enc = new TextEncoder();

function base64UrlDecode(input: string): Uint8Array {
  const b64 = input.replace(/-/g, "+").replace(/_/g, "/");
  const padded = b64 + "=".repeat((4 - (b64.length % 4)) % 4);
  const bin = atob(padded);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

/** Constant-time compare of two byte arrays. */
export function timingSafeEqualBytes(a: Uint8Array, b: Uint8Array): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a[i] ^ b[i];
  return diff === 0;
}

async function hmac(payload: string, secret: string): Promise<Uint8Array> {
  const key = await crypto.subtle.importKey("raw", enc.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const sig = await crypto.subtle.sign("HMAC", key, enc.encode(payload));
  return new Uint8Array(sig);
}

/** Same base64url encoding the main app uses (no padding, - and _). */
export function base64UrlEncode(bytes: Uint8Array): string {
  let bin = "";
  for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

/** Mint a session token (used by tests and by tooling, not by AUDIT itself). */
export async function signWorkspaceSession(payload: WorkspaceSession, secret: string): Promise<string> {
  const body = base64UrlEncode(enc.encode(JSON.stringify(payload)));
  const sig = base64UrlEncode(await hmac(body, secret));
  return `${body}.${sig}`;
}

/**
 * Verify signature and expiry. Returns the payload or null.
 * `now` is injectable so expiry is testable without waiting.
 */
export async function verifyWorkspaceSession(
  token: string | undefined | null,
  secret: string | undefined,
  now = Date.now(),
): Promise<WorkspaceSession | null> {
  if (!token || !secret) return null;
  const parts = token.split(".");
  if (parts.length !== 2) return null;
  const [payload, signature] = parts;
  const expected = base64UrlEncode(await hmac(payload, secret));
  if (!timingSafeEqualBytes(enc.encode(signature), enc.encode(expected))) return null;
  try {
    const parsed = JSON.parse(new TextDecoder().decode(base64UrlDecode(payload))) as WorkspaceSession;
    if (!parsed || typeof parsed.expiresAt !== "number") return null;
    if (parsed.expiresAt < now) return null;
    return parsed;
  } catch {
    return null;
  }
}

/**
 * Operator allowlist for workspace sessions. Jesse is the only operator by
 * default; more emails can be granted later without code changes:
 *   AUDIT_OPERATOR_EMAILS="jesse@oltrian.com,someone@oltrian.com"
 */
export const DEFAULT_OPERATOR_EMAILS = ["jesse@oltrian.com"];

export function allowedOperatorEmails(configured = process.env.AUDIT_OPERATOR_EMAILS): string[] {
  const list = (configured ?? "")
    .split(",")
    .map((e) => e.trim().toLowerCase())
    .filter(Boolean);
  return list.length ? list : DEFAULT_OPERATOR_EMAILS;
}

/** Is this verified workspace session allowed to operate AUDIT? */
export function isAuditOperator(session: WorkspaceSession | null, allowed = allowedOperatorEmails()): boolean {
  if (!session) return false;
  if (typeof session.expiresAt !== "number" || session.expiresAt < Date.now()) return false;
  if (!["founder", "admin"].includes(session.role)) return false;
  return allowed.includes((session.email ?? "").toLowerCase());
}
