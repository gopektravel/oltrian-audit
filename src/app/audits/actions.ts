"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireOperator } from "@/lib/auth";
import { getRepo } from "@/lib/server";
import { generateQuestions } from "@/research/questions";
import { resolveMapsLink } from "@/research/collectors/maps-link";
import { reviewAllowsSharing, reviewSchema, type Review } from "@/ai/analysts";
import type { BusinessIntelligence } from "@/domain/types";

export interface CreateAuditState {
  error?: string;
}

function cleanUrl(raw: string | null | undefined): string | null {
  const v = (raw ?? "").trim();
  if (!v) return null;
  const withProto = /^https?:\/\//i.test(v) ? v : `https://${v}`;
  try {
    const u = new URL(withProto);
    if (u.protocol !== "http:" && u.protocol !== "https:") return null;
    return u.toString();
  } catch {
    return null;
  }
}

export async function createAuditAction(_prev: CreateAuditState, formData: FormData): Promise<CreateAuditState> {
  await requireOperator();
  let businessName = String(formData.get("businessName") ?? "").trim();
  const websiteUrl = cleanUrl(String(formData.get("websiteUrl") ?? ""));
  if (formData.get("websiteUrl") && !websiteUrl) return { error: "That website URL does not look valid." };
  const mapsUrl = cleanUrl(String(formData.get("mapsUrl") ?? ""));
  const location = String(formData.get("location") ?? "").trim() || null;
  let coordinates: { lat: number; lng: number } | undefined;
  // One link is enough: resolve a Maps link into the business identity.
  if (!businessName && mapsUrl) {
    const place = await resolveMapsLink(mapsUrl);
    if (place?.name) businessName = place.name;
    if (place?.lat !== undefined && place.lng !== undefined) coordinates = { lat: place.lat, lng: place.lng };
  }
  if (!businessName) return { error: "A business name is required (or a Google Maps link we can resolve)." };
  const scoutCompany = String(formData.get("scoutCompany") ?? "").trim() || null;
  const repo = await getRepo();
  const audit = await repo.createAudit({
    businessName,
    websiteUrl,
    mapsUrl,
    source: scoutCompany ? "scout" : "manual",
    location,
    country: String(formData.get("country") ?? "").trim() || null,
    language: String(formData.get("language") ?? "en"),
    currency: String(formData.get("currency") ?? "EUR"),
    industry: String(formData.get("industry") ?? "").trim() || null,
    metadata: { ...(scoutCompany ? { scoutCompany } : {}), ...(coordinates ? { coordinates } : {}) },
  });
  const startResearch = formData.get("startResearch") === "on";
  if (startResearch) {
    await repo.enqueueJob(audit.id);
  }
  revalidatePath("/audits");
  redirect(`/audits/${audit.id}`);
}

export async function startResearchAction(auditId: string): Promise<void> {
  await requireOperator();
  const repo = await getRepo();
  await repo.enqueueJob(auditId);
  revalidatePath(`/audits/${auditId}`);
}

/** Re-audit: a new audit of the same business, linked to this one for history comparison. */
export async function reauditAction(auditId: string): Promise<void> {
  await requireOperator();
  const repo = await getRepo();
  const prev = await repo.getAudit(auditId);
  if (!prev) return;
  const next = await repo.createAudit({
    businessName: prev.business_name,
    websiteUrl: prev.website_url,
    mapsUrl: prev.maps_url,
    source: "reaudit",
    scoutProspectId: prev.scout_prospect_id,
    location: prev.location,
    country: prev.country,
    language: prev.language,
    currency: prev.currency,
    industry: prev.industry,
    previousAuditId: prev.id,
  });
  await repo.enqueueJob(next.id);
  revalidatePath("/audits");
  redirect(`/audits/${next.id}`);
}

export async function cancelResearchAction(auditId: string): Promise<void> {
  await requireOperator();
  const repo = await getRepo();
  await repo.cancelJobs(auditId);
  await repo.setStatus(auditId, "draft");
  revalidatePath(`/audits/${auditId}`);
}

export async function forceAnalysisAction(auditId: string): Promise<void> {
  await requireOperator();
  const repo = await getRepo();
  const job = await repo.latestJob(auditId);
  if (job) {
    await repo.updateCheckpoint(job.id, { ...(job.checkpoint ?? {}), force_analysis: true });
    await repo.retryJob(job.id, 0);
  } else {
    await repo.enqueueJob(auditId);
  }
  revalidatePath(`/audits/${auditId}`);
}

export async function answerQuestionAction(auditId: string, key: string, formData: FormData): Promise<void> {
  await requireOperator();
  const repo = await getRepo();
  const raw = formData.get("answer");
  const state = String(formData.get("state") ?? "answered") as "answered" | "unknown" | "not_applicable" | "skipped";
  let value: unknown = raw === null ? null : String(raw);
  if (formData.get("kind") === "multiselect") value = formData.getAll("answer").map(String);
  if (state === "answered" && formData.get("kind") === "boolean") value = String(raw) === "true";
  await repo.answerQuestion(auditId, key, value, state);
  // Recalculate financial inputs from answers so the report reflects them.
  const answers = await repo.answeredValues(auditId);
  const audit = await repo.getAudit(auditId);
  const { answersToFinancialInputs } = await import("@/research/questions");
  await repo.saveFinancialInputs(auditId, { ...answersToFinancialInputs(answers, audit?.currency ?? "EUR") }, "answers");
  revalidatePath(`/audits/${auditId}`);
}

export async function regenerateQuestionsAction(auditId: string): Promise<void> {
  await requireOperator();
  const repo = await getRepo();
  const bi = (await repo.getBi(auditId))?.document ?? ({ identity: { name: { value: "Business", confidence: "stated" }, locations: [] } } as BusinessIntelligence);
  const existing = await repo.answeredValues(auditId);
  const qs = generateQuestions(bi, existing);
  await repo.upsertQuestions(
    auditId,
    qs.map((q) => ({ key: q.key, section: q.section, question: q.question, why: q.why, inputType: q.inputType, options: q.options, priority: q.priority })),
  );
  revalidatePath(`/audits/${auditId}`);
}

export async function saveFinancialsAction(auditId: string, formData: FormData): Promise<void> {
  await requireOperator();
  const repo = await getRepo();
  const existing = await repo.getFinancialInputs(auditId);
  const inputs: Record<string, unknown> = { ...(existing?.inputs ?? {}) };
  for (const [k, v] of formData.entries()) {
    if (k === "$ACTION_ID") continue;
    const n = Number(String(v).replace(/[^\d.-]/g, ""));
    if (String(v).trim() === "") delete inputs[k];
    else if (Number.isFinite(n) && k !== "currency") inputs[k] = n;
    else inputs[k] = String(v);
  }
  await repo.saveFinancialInputs(auditId, inputs, "operator");
  revalidatePath(`/audits/${auditId}/financials`);
  revalidatePath(`/audits/${auditId}`);
}

export async function setFindingStatusAction(auditId: string, findingId: string, status: "accepted" | "dismissed" | "corrected" | "open"): Promise<void> {
  await requireOperator();
  const repo = await getRepo();
  await repo.setFindingStatus(auditId, findingId, status);
  revalidatePath(`/audits/${auditId}/findings`);
}

export async function addNoteAction(auditId: string, formData: FormData): Promise<void> {
  await requireOperator();
  const body = String(formData.get("body") ?? "").trim();
  if (!body) return;
  const repo = await getRepo();
  await repo.addNote(auditId, body);
  revalidatePath(`/audits/${auditId}`);
}

export async function approveReportAction(auditId: string): Promise<void> {
  await requireOperator();
  const repo = await getRepo();
  const report = await repo.getReport(auditId);
  if (!report) throw new Error("no report to approve");
  await repo.approveReport(auditId, "operator");
  revalidatePath(`/audits/${auditId}`);
}

export async function createShareAction(auditId: string, formData: FormData): Promise<void> {
  await requireOperator();
  const repo = await getRepo();
  const report = await repo.getReport(auditId);
  if (!report?.approved_at) throw new Error("approve the report before sharing it");
  // The review gate is server-side too: a blocking objection must stop the
  // share even when the request is crafted instead of clicked in the UI.
  const review = (await repo.getStagePayload(auditId, "review")) as Review | null;
  // A malformed payload is treated as blocking: never share on an unreadable gate.
  const parsed = review ? reviewSchema.safeParse(review) : null;
  if (parsed && !parsed.success) throw new Error("the stored review is unreadable; re-run the review before sharing");
  if (parsed?.data && !reviewAllowsSharing(parsed.data)) throw new Error("the independent review has blocking objections; resolve them before sharing");
  const { newShareToken } = await import("@/lib/share");
  const { token, hash } = newShareToken();
  const days = Number(formData.get("expiresDays") ?? 0);
  const expiresAt = days > 0 ? new Date(Date.now() + days * 86400_000).toISOString() : null;
  const label = String(formData.get("label") ?? "").trim() || null;
  await repo.createShare(auditId, hash, label ?? undefined, expiresAt);
  await repo.setStatus(auditId, "shared");
  // Show the token once via a cookie so the operator can copy it (never stored raw).
  // Cookie is short-lived, httpOnly, sameSite=lax and secure in production.
  const { cookies } = await import("next/headers");
  (await cookies()).set(`audit_last_share_${auditId}`, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    maxAge: 300,
    path: "/",
  });
  revalidatePath(`/audits/${auditId}/share`);
}

export async function revokeShareAction(auditId: string, shareId: string): Promise<void> {
  await requireOperator();
  const repo = await getRepo();
  await repo.revokeShare(auditId, shareId);
  revalidatePath(`/audits/${auditId}/share`);
}
