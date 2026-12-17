/**
 * Evidence store: deduplicates observations by content hash and persists them.
 * Pure helpers here; the DB persistence lives in the repository layer.
 */

import { createHash } from "node:crypto";
import type { Confidence } from "../domain/types";

export interface EvidenceInput {
  collector: string;
  kind: string;
  claim: string;
  value?: unknown;
  sourceUrl?: string;
  confidence?: Confidence;
}

export interface EvidenceRecord extends EvidenceInput {
  confidence: Confidence;
  contentHash: string;
  observedAt: string;
}

export function evidenceHash(e: EvidenceInput): string {
  const canonical = JSON.stringify({ collector: e.collector, kind: e.kind, claim: e.claim, value: e.value ?? null, sourceUrl: e.sourceUrl ?? null });
  return createHash("sha256").update(canonical).digest("hex");
}

export function makeEvidence(e: EvidenceInput, observedAt = new Date().toISOString()): EvidenceRecord {
  return { ...e, confidence: e.confidence ?? "verified", contentHash: evidenceHash(e), observedAt };
}

/** Dedupe a batch preserving first occurrence order. */
export function dedupeEvidence(records: EvidenceRecord[]): EvidenceRecord[] {
  const seen = new Set<string>();
  return records.filter((r) => (seen.has(r.contentHash) ? false : (seen.add(r.contentHash), true)));
}
