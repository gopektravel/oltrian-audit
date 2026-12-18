"use client";

import { useTransition } from "react";
import { Button } from "@/components/ui/kit";
import { cancelResearchAction, forceAnalysisAction, reauditAction, startResearchAction } from "../actions";

export function AuditControls({
  auditId,
  status,
  hasJob,
  awaitingAnswers,
}: {
  auditId: string;
  status: string;
  hasJob: boolean;
  awaitingAnswers: boolean;
}) {
  const [pending, startTransition] = useTransition();
  const run = (fn: () => Promise<void>) => startTransition(() => fn());

  const canStart = ["draft", "ready", "failed"].includes(status) || awaitingAnswers;
  const running = ["queued", "researching", "analyzing", "reviewing"].includes(status);

  return (
    <div className="flex flex-wrap items-center gap-2">
      {canStart && !running && (
        <Button size="sm" disabled={pending} onClick={() => run(() => startResearchAction(auditId))}>
          {awaitingAnswers ? "Resume pipeline" : hasJob ? "Continue pipeline" : "Start research"}
        </Button>
      )}
      {awaitingAnswers && (
        <Button size="sm" variant="lime" disabled={pending} onClick={() => run(() => forceAnalysisAction(auditId))}>
          Analyze without answers
        </Button>
      )}
      {running && (
        <Button size="sm" variant="danger" disabled={pending} onClick={() => run(() => cancelResearchAction(auditId))}>
          Cancel
        </Button>
      )}
      {!running && status !== "draft" && (
        <Button size="sm" variant="outline" disabled={pending} onClick={() => run(() => reauditAction(auditId))} title="New audit of the same business, linked for history comparison">
          Re-audit
        </Button>
      )}
    </div>
  );
}
