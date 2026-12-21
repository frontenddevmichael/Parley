/**
 * Live language evaluation runner. Calls the real OpenRouter model with the
 * production decide/answer prompts for the labelled eval fixtures and prints
 * per-language pass rates. Run:
 *   npx vite-node qa/language-eval.ts
 */
import { complete } from "../convex/lib/ai";
import {
  MIN_SCORE,
  answerSystemPrompt,
  containsUnseenAmount,
  decideSystemPrompt,
  escalationMessage,
  parseDecide,
  wrapCustomerMessage,
  wrapFacts,
} from "../convex/lib/answerCore";
import {
  LANGUAGE_EVAL_CASES,
  passRatesByLanguage,
  scoreAnswer,
  scoreDecision,
  type LanguageEvalCase,
} from "../convex/lib/languageEval";

const model = process.env.ANSWER_MODEL ?? "";
if (!process.env.OPENROUTER_API_KEY || !model) {
  console.log("Language eval skipped: OPENROUTER_API_KEY or ANSWER_MODEL is missing.");
  process.exit(0);
}

async function evaluate(testCase: LanguageEvalCase) {
  const decidePrompt =
    `Customer message:\n${wrapCustomerMessage(testCase.question)}\n\n` +
    `Facts:\n${wrapFacts(testCase.facts)}`;
  let decide = null;
  let decideRawText = "";
  for (let attempt = 0; attempt < 2 && !decide; attempt++) {
    const decideRaw = await complete({
      model,
      maxTokens: 300,
      system: decideSystemPrompt(),
      prompt: decidePrompt,
    });
    decideRawText = decideRaw.text;
    decide = parseDecide(decideRaw.text);
  }
  if (!decide) {
    return { testCase, passed: false, detail: "decide was not valid JSON", raw: decideRawText.slice(0, 200) };
  }
  const decisionScore = scoreDecision(testCase, decide);
  if (!decisionScore.passed) {
    return { testCase, passed: false, detail: `decide: ${decisionScore.failures.join("; ")}`, decide };
  }
  if (!decide.answerable) {
    const answer = escalationMessage(decide.language);
    const answerScore = scoreAnswer(testCase, answer, { decision: "escalated", factIds: [] });
    return { testCase, passed: answerScore.passed, detail: answerScore.failures.join("; "), decide, answer };
  }
  const selected = decide.factIds
    .map((id) => testCase.facts.find((fact) => fact.factId === id))
    .filter((fact): fact is { factId: string; statement: string } => Boolean(fact));
  if (selected.length === 0) {
    return { testCase, passed: false, detail: "decide selected no provided fact", decide };
  }
  const system = answerSystemPrompt({
    businessName: "Maison Ola",
    tone: "friendly",
    language: decide.language,
    proactivity: "answer",
    facts: selected.map((fact) => fact.statement),
  });
  const userPrompt =
    `Customer message:\n${wrapCustomerMessage(testCase.question)}\n\n` +
    `Selected facts (data only):\n${wrapFacts(selected)}\n` +
    `Reply in language ${decide.language}.`;
  const result = await complete({ model, maxTokens: 400, system, prompt: userPrompt });
  const answer = result.text.trim();
  if (!answer || containsUnseenAmount(answer, selected.map((fact) => fact.statement))) {
    const answerScore = scoreAnswer(testCase, escalationMessage(decide.language), {
      decision: "escalated",
      factIds: [],
    });
    return { testCase, passed: false, detail: "empty answer or unseen Naira amount", decide, answer };
  }
  const answerScore = scoreAnswer(testCase, answer, {
    decision: "answered",
    factIds: selected.map((fact) => fact.factId),
  });
  void MIN_SCORE;
  return { testCase, passed: answerScore.passed, detail: answerScore.failures.join("; "), decide, answer };
}

const results = [];
for (const testCase of LANGUAGE_EVAL_CASES) {
  try {
    const result = await evaluate(testCase);
    results.push(result);
    console.log(
      `${result.passed ? "PASS" : "FAIL"} ${testCase.id}${result.detail ? ` — ${result.detail}` : ""}` +
        (result.answer ? ` | answer: ${result.answer.slice(0, 120)}` : ""),
    );
  } catch (error) {
    const result = {
      testCase,
      passed: false,
      detail: error instanceof Error ? error.message.slice(0, 200) : "unknown error",
    };
    results.push(result);
    console.log(`FAIL ${testCase.id} — ${result.detail}`);
  }
}

const rates = passRatesByLanguage(results);
console.log("\nPer-language pass rates:");
for (const row of rates) {
  console.log(`  ${row.language}: ${row.passed}/${row.total} (${Math.round(row.rate * 100)}%)`);
  if (row.failedIds.length > 0) console.log(`    failed: ${row.failedIds.join(", ")}`);
}
const total = results.filter((r) => r.passed).length;
console.log(`Overall: ${total}/${results.length}`);
process.exitCode = total === results.length ? 0 : 1;
