/**
 * Share tokens for customer reports.
 * 32 random bytes -> base64url token (only ever shown once to the operator);
 * the database stores only the SHA-256 hash. Revocable and expirable.
 */

import { createHash, randomBytes } from "node:crypto";

export function newShareToken(): { token: string; hash: string } {
  const token = randomBytes(32).toString("base64url");
  return { token, hash: hashShareToken(token) };
}

export function hashShareToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

export function shareIsActive(share: { revoked_at: string | null; expires_at: string | null }, now = new Date()): boolean {
  if (share.revoked_at) return false;
  if (share.expires_at && new Date(share.expires_at) <= now) return false;
  return true;
}

export const SQL_ACTIVE_SHARE = "revoked_at is null and (expires_at is null or expires_at > now())";
