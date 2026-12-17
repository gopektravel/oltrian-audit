"use client";

import { useTransition } from "react";
import type { QuestionRow } from "@/lib/db/repository";
import { Badge, Button } from "@/components/ui/kit";
import { answerQuestionAction } from "../../actions";

const field = "h-10 w-full rounded-lg border border-line bg-paper px-3 text-sm text-charcoal outline-none transition-colors focus:border-forest";

export function QuestionForm({ auditId, question }: { auditId: string; question: QuestionRow }) {
  const [pending, startTransition] = useTransition();
  const answered = question.answer_state === "answered";
  const answerValue = answered ? (typeof question.answer === "object" && question.answer !== null ? "" : String(question.answer ?? "")) : "";

  return (
    <div>
      <div className="flex items-start justify-between gap-3">
        <label htmlFor={`q-${question.key}`} className="text-sm font-medium leading-snug text-charcoal">
          {question.question}
        </label>
        <div className="flex shrink-0 items-center gap-1.5">
          {question.priority >= 85 && <Badge tone="amber">essential</Badge>}
          {question.answer_state !== "unanswered" && <Badge tone={answered ? "leaf" : "neutral"}>{question.answer_state.replace("_", " ")}</Badge>}
        </div>
      </div>
      {question.why && <p className="mt-1 text-[12.5px] leading-relaxed text-muted">{question.why}</p>}
      <form
        id={`q-${question.key}`}
        className="mt-2.5 flex flex-wrap items-center gap-2"
        action={(fd: FormData) => startTransition(() => answerQuestionAction(auditId, question.key, fd))}
      >
        <input type="hidden" name="kind" value={question.input_type} />
        {question.input_type === "select" ? (
          <select name="answer" defaultValue={answerValue} className={`${field} max-w-sm`} aria-label={question.question}>
            <option value="">Choose…</option>
            {question.options.map((o) => (
              <option key={o.value} value={o.value}>{o.label}</option>
            ))}
          </select>
        ) : question.input_type === "multiselect" ? (
          <div className="grid w-full gap-1.5 sm:grid-cols-2">
            {question.options.map((o) => (
              <label key={o.value} className="flex items-center gap-2 rounded-lg border border-line bg-paper px-3 py-2 text-[13px]">
                <input type="checkbox" name="answer" value={o.value} defaultChecked={Array.isArray(question.answer) && question.answer.includes(o.value)} className="h-4 w-4 accent-[#153d2e]" />
                {o.label}
              </label>
            ))}
          </div>
        ) : question.input_type === "boolean" ? (
          <select name="answer" defaultValue={answerValue} className={`${field} max-w-[200px]`} aria-label={question.question}>
            <option value="">Choose…</option>
            <option value="true">Yes</option>
            <option value="false">No</option>
          </select>
        ) : (
          <input
            name="answer"
            type={["number", "currency", "percent"].includes(question.input_type) ? "text" : "text"}
            inputMode={["number", "currency", "percent"].includes(question.input_type) ? "decimal" : "text"}
            defaultValue={answerValue}
            placeholder={question.input_type === "currency" ? "amount in the audit currency" : question.input_type === "percent" ? "e.g. 40 or 40%" : ""}
            className={`${field} max-w-sm`}
            aria-label={question.question}
          />
        )}
        <Button type="submit" size="sm" disabled={pending}>
          {pending ? "Saving…" : "Save"}
        </Button>
        <button type="submit" name="state" value="unknown" className="rounded-full px-2.5 py-1.5 text-[12px] text-muted hover:text-forest" disabled={pending}>
          unknown
        </button>
        <button type="submit" name="state" value="not_applicable" className="rounded-full px-2.5 py-1.5 text-[12px] text-muted hover:text-forest" disabled={pending}>
          n/a
        </button>
      </form>
    </div>
  );
}
