/**
 * Messaging analysis (StoryBrand-informed), deterministic part.
 *
 * Scores the business's actual copy against the questions a customer silently
 * asks: What is it? Who is it for? What do I get? Why trust you? What next?
 * The AI pass (analysts.ts) then proposes concrete rewrites from this evidence.
 *
 * Pure functions over extracted text - no network, fully testable.
 */

export interface MessagingEvidence {
  heroHeadline?: string;
  title?: string;
  description?: string;
  h1: string[];
  headings: string[];
  primaryCtas: string[];
  sampleText: string;
}

export interface MessagingCheck {
  key: string;
  question: string;
  /** 0..1 - how well the copy answers this question. */
  score: number;
  evidence: string[];
  issue?: string;
}

export interface MessagingAnalysis {
  checks: MessagingCheck[];
  score: number; // 0..1 overall
  jargon: string[];
  weakCtas: string[];
  strongCtas: string[];
  customerFirst: boolean;
}

/** First person plural / company-centric openers ("We are...", "Wij zijn..."). */
const COMPANY_CENTRIC = /^(we|wij|our|ons|onze|the company|het bedrijf)\b/i;
/** Weak, generic CTA text. */
const WEAK_CTA = /^(contact( us| ons)?|more info|meer info|read more|lees meer|click here|klik hier|submit|send|verstuur|get in touch|neem contact op)$/i;
/** Stronger, outcome- or action-specific CTA text. */
const STRONG_CTA = /(get|request|book|start|claim|download|call|bel|vraag|plan|reserveer|ontvang|krijg|probeer|try)\b/i;
/** Buzzwords that say nothing specific about the offer. */
const JARGON = [
  "solutions", "synergy", "innovative", "state-of-the-art", "best-in-class", "world-class",
  "leading", "passionate", "passion", "one-stop", "cutting-edge", "leverage", "holistic", "turnkey",
  "beste", "toonaangevende", "innovatieve", "totaaloplossing", "op maat", "passie",
];
/** Problem words customers use about their own pain. */
const PROBLEM_WORDS = /(problem|issue|broken|leak|urgent|emergency|worry|stress|hard|difficult|slow|expensive|confus|problem|kapot|lek|spoed|lastig|moeilijk|traag|duur|onduidelijk)/i;
/** Outcome words. */
const OUTCOME_WORDS = /(fixed|repair|fast|quick|without|guarantee|secure|grow|save|more|less|ready|done|opgelost|snel|zonder|garantie|veilig|groei|bespaar|meer|minder|klaar)/i;
/** Trust signals in copy. */
const TRUST_WORDS = /(years|since|sinds|reviews|rated|beoordeeld|certified|gecertificeerd|guarantee|garantie|warranty|experience|ervaring|team|award|erkend)/i;

const words = (s: string) => s.split(/\s+/).filter(Boolean);

function sentences(text: string): string[] {
  return text
    .split(/(?<=[.!?])\s+|\n+/)
    .map((s) => s.trim())
    .filter((s) => s.length > 0);
}

/** Analyse extracted copy. Language-agnostic keyword sets include NL and EN. */
export function analyzeMessaging(ev: MessagingEvidence): MessagingAnalysis {
  const hero = (ev.heroHeadline ?? ev.h1[0] ?? ev.title ?? "").trim();
  const all = [hero, ev.title ?? "", ev.description ?? "", ...ev.h1, ...ev.headings, ev.sampleText].join(" ");
  const lower = all.toLowerCase();
  const checks: MessagingCheck[] = [];
  const push = (key: string, question: string, hit: boolean, evidence: string[], issue?: string, partial = 0.5) =>
    checks.push({ key, question, score: hit ? 1 : evidence.length ? partial : 0, evidence, issue: hit ? undefined : issue });

  // 1. What is it? (offer clarity in the hero)
  const offerish = /(service|dienst|repair|install|consult|advies|treat|behandel|bakery|bakkerij|clinic|praktijk|studio|agency|bureau|software|shop|winkel)/i.test(hero + " " + (ev.description ?? ""));
  push("offer", "Can a visitor tell what you offer from the hero?", offerish, hero ? [hero] : [], "The hero does not say what the business does.");

  // 2. Who is it for?
  const audience = /(for |voor |help|helpen|families|gezinnen|business|bedrijven|homeowners|huiseigenaren|patients|patiënten|customers|klanten|teams)/i.test(lower);
  push("audience", "Is the customer clearly identified?", audience, sentences(hero + " " + (ev.description ?? "")).slice(0, 1), "No explicit audience - the copy could be for anyone.");

  // 3. What problem / desired outcome?
  const problem = PROBLEM_WORDS.test(lower);
  const outcome = OUTCOME_WORDS.test(lower);
  push("problem", "Is the customer's problem recognisable?", problem, firstMatch(lower, PROBLEM_WORDS, all), "The copy never names the customer's problem.");
  push("outcome", "Is the desired outcome obvious?", outcome, firstMatch(lower, OUTCOME_WORDS, all), "No concrete outcome is promised.");

  // 4. Authority / empathy / trust
  const trust = TRUST_WORDS.test(lower);
  push("trust", "Is there a reason to trust you?", trust, firstMatch(lower, TRUST_WORDS, all), "No trust signals (experience, reviews, guarantees) in the copy.");

  // 5. CTA
  const ctas = ev.primaryCtas.map((c) => c.trim()).filter(Boolean);
  const strongCtas = ctas.filter((c) => STRONG_CTA.test(c) && !WEAK_CTA.test(c));
  const weakCtas = ctas.filter((c) => WEAK_CTA.test(c));
  const ctaScore = strongCtas.length ? 1 : ctas.length ? 0.33 : 0;
  checks.push({
    key: "cta",
    question: "Is the next step unmistakable?",
    score: ctaScore,
    evidence: ctas.slice(0, 5),
    issue: strongCtas.length ? undefined : ctas.length ? "The call to action is generic ('contact us') - it does not promise a next step." : "No clear call to action was found.",
  });

  // 6. Customer-first language
  const firstSentence = sentences(hero)[0] ?? hero;
  const customerFirst = firstSentence.length > 0 && !COMPANY_CENTRIC.test(firstSentence);
  push("customer-first", "Does the hero open with the customer, not the company?", customerFirst, firstSentence ? [firstSentence] : [], "The hero starts with 'we/our' instead of the customer.");

  const jargon = JARGON.filter((j) => lower.includes(j));

  const score = checks.reduce((s, c) => s + c.score, 0) / checks.length;
  return { checks, score: Math.round(score * 100) / 100, jargon, weakCtas, strongCtas, customerFirst };
}

function firstMatch(lower: string, re: RegExp, original: string): string[] {
  const m = lower.match(re);
  if (!m) return [];
  const idx = lower.indexOf(m[0]);
  return [original.slice(Math.max(0, idx - 30), idx + 50).trim()];
}

/** Build the evidence bundle from a crawled homepage. */
export function messagingEvidenceFrom(opts: { title?: string; description?: string; h1: string[]; headings: string[]; ctas: string[]; text: string }): MessagingEvidence {
  const wordsArr = words(opts.text);
  return {
    heroHeadline: opts.h1[0],
    title: opts.title,
    description: opts.description,
    h1: opts.h1,
    headings: opts.headings.slice(0, 20),
    primaryCtas: opts.ctas.slice(0, 10),
    sampleText: wordsArr.slice(0, 600).join(" "),
  };
}
