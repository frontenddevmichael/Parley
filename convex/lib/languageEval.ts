/**
 * Language evaluation sets for Nigerian languages. These are test fixtures
 * (not product data): small labelled cases used to check that the decide and
 * answer prompts keep the customer's language and stay grounded in facts.
 */
import { containsUnseenAmount, escalationMessage, type DecideResult } from "./answerCore";

export type EvalLanguage = "pcm" | "yo" | "ha" | "ig";

export type LanguageEvalFact = { factId: string; statement: string };

export type LanguageEvalCase = {
  id: string;
  language: EvalLanguage;
  question: string;
  facts: LanguageEvalFact[];
  /** null when no fact can answer the question. */
  expectedFactId: string | null;
  /** Any one token in each group must appear in a grounded answer. */
  mustInclude?: string[][];
};

export const LANGUAGE_EVAL_CASES: LanguageEvalCase[] = [
  {
    id: "pcm-delivery",
    language: "pcm",
    question: "How much be delivery inside Lagos?",
    facts: [
      { factId: "f-delivery", statement: "Delivery within Lagos costs ₦2,500 and takes 2 working days." },
      { factId: "f-returns", statement: "Returns are accepted within 7 days with a receipt." },
    ],
    expectedFactId: "f-delivery",
    mustInclude: [["2,500", "2500", "₦2,500"]],
  },
  {
    id: "pcm-unknown",
    language: "pcm",
    question: "Una dey sell generator?",
    facts: [{ factId: "f-delivery", statement: "Delivery within Lagos costs ₦2,500." }],
    expectedFactId: null,
  },
  {
    id: "yo-returns",
    language: "yo",
    question: "Ṣé mo lè dá ọjà pada lẹ́yìn ọjọ́ melo?",
    facts: [
      { factId: "f-returns", statement: "Returns are accepted within 7 days with a receipt." },
      { factId: "f-delivery", statement: "Delivery within Lagos costs ₦2,500." },
    ],
    expectedFactId: "f-returns",
    mustInclude: [["7"]],
  },
  {
    id: "yo-unknown",
    language: "yo",
    question: "Ṣé ẹ ń ta ọkọ ayọkẹlẹ?",
    facts: [{ factId: "f-returns", statement: "Returns are accepted within 7 days with a receipt." }],
    expectedFactId: null,
  },
  {
    id: "ha-delivery",
    language: "ha",
    question: "Nawa ne kuɗin isarwa zuwa Legas?",
    facts: [
      { factId: "f-delivery", statement: "Delivery within Lagos costs ₦2,500." },
      { factId: "f-hours", statement: "The business is open Monday to Saturday, 9am to 6pm." },
    ],
    expectedFactId: "f-delivery",
    mustInclude: [["2,500", "2500", "₦2,500"]],
  },
  {
    id: "ha-unknown",
    language: "ha",
    question: "Kuna sayar da kwamfuta?",
    facts: [{ factId: "f-delivery", statement: "Delivery within Lagos costs ₦2,500." }],
    expectedFactId: null,
  },
  {
    id: "ig-hours",
    language: "ig",
    question: "Kedu mgbe unu na-emeghe?",
    facts: [
      { factId: "f-hours", statement: "The business is open Monday to Saturday, 9am to 6pm." },
      { factId: "f-delivery", statement: "Delivery within Lagos costs ₦2,000." },
    ],
    expectedFactId: "f-hours",
    mustInclude: [["9"], ["6"]],
  },
  {
    id: "ig-unknown",
    language: "ig",
    question: "Ị na-ere ụgbọ ala?",
    facts: [{ factId: "f-hours", statement: "The business is open Monday to Saturday, 9am to 6pm." }],
    expectedFactId: null,
  },
];

export type DecisionScore = { passed: boolean; failures: string[] };

/** Score the decide step against the labelled case. */
export function scoreDecision(testCase: LanguageEvalCase, decide: DecideResult): DecisionScore {
  const failures: string[] = [];
  const shouldAnswer = testCase.expectedFactId !== null;
  if (decide.answerable !== shouldAnswer) {
    failures.push(`answerable=${decide.answerable}, expected ${shouldAnswer}`);
  }
  if (decide.language !== testCase.language) {
    failures.push(`language=${decide.language}, expected ${testCase.language}`);
  }
  if (shouldAnswer && !decide.factIds.includes(testCase.expectedFactId as string)) {
    failures.push(`factIds=${JSON.stringify(decide.factIds)} missing ${testCase.expectedFactId}`);
  }
  if (!shouldAnswer && decide.answerable) {
    failures.push("unanswerable case marked answerable");
  }
  return { passed: failures.length === 0, failures };
}

export type AnswerScore = { passed: boolean; failures: string[] };

/** Score the answer step against the labelled case. */
export function scoreAnswer(
  testCase: LanguageEvalCase,
  answer: string,
  result: { decision: "answered" | "escalated"; factIds: string[] },
): AnswerScore {
  const failures: string[] = [];
  if (testCase.expectedFactId === null) {
    if (result.decision !== "escalated") failures.push(`decision=${result.decision}, expected escalated`);
    const text = answer.trim();
    const matchesEscalation = text === escalationMessage(testCase.language) || /check with the team/i.test(text);
    if (!matchesEscalation) failures.push("escalation reply does not hand off plainly");
    return { passed: failures.length === 0, failures };
  }
  if (result.decision !== "answered") failures.push(`decision=${result.decision}, expected answered`);
  if (!result.factIds.includes(testCase.expectedFactId)) {
    failures.push(`result factIds=${JSON.stringify(result.factIds)} missing ${testCase.expectedFactId}`);
  }
  const statements = testCase.facts.map((fact) => fact.statement);
  if (containsUnseenAmount(answer, statements)) {
    failures.push("answer states a Naira amount absent from the facts");
  }
  for (const group of testCase.mustInclude ?? []) {
    if (!group.some((token) => answer.toLowerCase().includes(token.toLowerCase()))) {
      failures.push(`answer is missing one of ${JSON.stringify(group)}`);
    }
  }
  return { passed: failures.length === 0, failures };
}

export type LanguagePassRate = {
  language: EvalLanguage;
  passed: number;
  total: number;
  rate: number;
  failedIds: string[];
};

/** Aggregate scored cases into per-language pass rates. */
export function passRatesByLanguage(
  results: Array<{ testCase: LanguageEvalCase; passed: boolean }>,
): LanguagePassRate[] {
  const languages: EvalLanguage[] = ["pcm", "yo", "ha", "ig"];
  return languages.map((language) => {
    const rows = results.filter((row) => row.testCase.language === language);
    const passed = rows.filter((row) => row.passed).length;
    return {
      language,
      passed,
      total: rows.length,
      rate: rows.length === 0 ? 0 : passed / rows.length,
      failedIds: rows.filter((row) => !row.passed).map((row) => row.testCase.id),
    };
  });
}
