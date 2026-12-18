import { notFound } from "next/navigation";
import { getRepo } from "@/lib/server";
import { Button, Card, SectionTitle } from "@/components/ui/kit";
import { regenerateQuestionsAction } from "../../actions";
import { QuestionForm } from "./question-form";
import { DiscoveryPanel } from "@/components/audit/discovery-panel";

const SECTION_LABELS: Record<string, string> = {
  goals: "Goals",
  money: "Money",
  web: "Website",
  communication: "Communication",
  capacity: "Capacity",
  marketing: "Marketing",
  sales: "Sales",
  visibility: "Visibility",
  operations: "Operations",
  general: "General",
};

export default async function QuestionsPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const repo = await getRepo();
  const audit = await repo.getAudit(id);
  if (!audit) notFound();
  const questions = await repo.listQuestions(id);
  const sections = [...new Set(questions.map((q) => q.section))];
  const answered = questions.filter((q) => q.answer_state === "answered").length;

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <SectionTitle
          eyebrow="Discovery questionnaire"
          title="What only the owner knows"
          sub="Generated from the research gaps. Answers are stored as stated facts and drive the financial engine. Skip anything you cannot answer - unknowns are respected, never invented."
        />
        <form action={regenerateQuestionsAction.bind(null, id)}>
          <Button type="submit" variant="outline" size="sm">Regenerate from research</Button>
        </form>
      </div>
      <Card className="p-5 md:p-6">
        <h3 className="display text-lg text-forest">Live operational discovery</h3>
        <p className="mb-4 mt-1 text-[13px] text-muted">Use this during the conversation with the owner: pick a workflow, enter volumes and time, and watch the impact update. Nothing here is saved to the audit.</p>
        <DiscoveryPanel currency={audit.currency} />
      </Card>
      {questions.length === 0 ? (
        <Card className="p-8 text-sm text-muted">Questions are generated during the pipeline. Start research first.</Card>
      ) : (
        <>
          <div className="font-mono text-[11px] uppercase tracking-[0.14em] text-muted">
            {answered} of {questions.length} answered
          </div>
          {sections.map((section) => (
            <Card key={section} className="p-5 md:p-6">
              <h3 className="display text-lg text-forest">{SECTION_LABELS[section] ?? section}</h3>
              <div className="mt-4 space-y-6">
                {questions.filter((q) => q.section === section).map((q) => (
                  <QuestionForm key={q.key} auditId={id} question={q} />
                ))}
              </div>
            </Card>
          ))}
        </>
      )}
    </div>
  );
}
