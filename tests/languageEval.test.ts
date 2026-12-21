import { describe, expect, test } from "vitest";
import { answerSystemPrompt, decideSystemPrompt, escalationMessage, parseDecide } from "../convex/lib/answerCore";
import {
  LANGUAGE_EVAL_CASES,
  passRatesByLanguage,
  scoreAnswer,
  scoreDecision,
} from "../convex/lib/languageEval";

describe("T7.3 language eval fixtures and prompts", () => {
  test("eval sets cover Pidgin, Yoruba, Hausa and Igbo with answerable and unknown cases", () => {
    const languages = [...new Set(LANGUAGE_EVAL_CASES.map((c) => c.language))].sort();
    expect(languages).toEqual(["ha", "ig", "pcm", "yo"]);
    for (const language of languages) {
      const rows = LANGUAGE_EVAL_CASES.filter((c) => c.language === language);
      expect(rows.some((c) => c.expectedFactId !== null)).toBe(true);
      expect(rows.some((c) => c.expectedFactId === null)).toBe(true);
      for (const row of rows) {
        const expected = row.expectedFactId;
        if (expected !== null) {
          expect(row.facts.some((f) => f.factId === expected)).toBe(true);
          expect(row.mustInclude && row.mustInclude.length > 0).toBe(true);
        }
      }
    }
    expect(LANGUAGE_EVAL_CASES.length).toBeGreaterThanOrEqual(8);
  });

  test("decide prompt names each supported language and keeps negative facts answerable", () => {
    const prompt = decideSystemPrompt();
    expect(prompt).toContain("pcm = Nigerian Pidgin");
    expect(prompt).toContain("yo = Yoruba");
    expect(prompt).toContain("ha = Hausa");
    expect(prompt).toContain("ig = Igbo");
    expect(prompt).toContain("does not offer something");
    expect(prompt).toContain("Reply with JSON only");
  });

  test("answer prompt tells the model to reply in the customer's language even when facts are English", () => {
    const prompt = answerSystemPrompt({
      businessName: "Maison Ola",
      tone: "friendly",
      language: "pcm",
      proactivity: "answer",
      facts: ["Delivery within Lagos costs ₦2,500."],
    });
    expect(prompt).toContain("Reply in the customer's language (pcm)");
    expect(prompt).toContain("answer in that same language even when the facts are in English");
    expect(prompt).toContain("Answer only from the numbered facts");
  });

  test("decision scoring accepts grounded choices and rejects wrong language, fact or answerability", () => {
    const testCase = LANGUAGE_EVAL_CASES.find((c) => c.id === "pcm-delivery")!;
    const good = parseDecide(
      JSON.stringify({
        answerable: true,
        factIds: ["f-delivery"],
        intent: "price_check",
        persona: "customer",
        language: "pcm",
      }),
    )!;
    expect(scoreDecision(testCase, good).passed).toBe(true);

    expect(scoreDecision(testCase, { ...good, language: "en" }).failures.join(" ")).toContain("language=en");
    expect(scoreDecision(testCase, { ...good, factIds: ["f-returns"] }).failures.join(" ")).toContain("missing f-delivery");
    expect(scoreDecision(testCase, { ...good, answerable: false }).passed).toBe(false);

    const unknown = LANGUAGE_EVAL_CASES.find((c) => c.id === "pcm-unknown")!;
    expect(
      scoreDecision(unknown, {
        answerable: false,
        factIds: [],
        intent: "other",
        persona: "customer",
        language: "pcm",
      }).passed,
    ).toBe(true);
    expect(
      scoreDecision(unknown, {
        answerable: true,
        factIds: ["f-delivery"],
        intent: "other",
        persona: "customer",
        language: "pcm",
      }).failures.join(" "),
    ).toContain("unanswerable case marked answerable");
  });

  test("answer scoring enforces grounding, required facts and plain escalation when unknown", () => {
    const delivery = LANGUAGE_EVAL_CASES.find((c) => c.id === "pcm-delivery")!;
    const answered = { decision: "answered" as const, factIds: ["f-delivery"] };
    expect(scoreAnswer(delivery, "Delivery inside Lagos na ₦2,500.", answered).passed).toBe(true);
    expect(scoreAnswer(delivery, "Delivery is free.", answered).failures.join(" ")).toContain("2,500");
    expect(scoreAnswer(delivery, "Delivery costs ₦9,999.", answered).failures.join(" ")).toContain("Naira amount");
    expect(scoreAnswer(delivery, "Na ₦2,500.", { decision: "answered", factIds: ["f-returns"] }).failures.join(" ")).toContain(
      "missing f-delivery",
    );
    expect(scoreAnswer(delivery, "Na ₦2,500.", { decision: "escalated", factIds: [] }).failures.join(" ")).toContain(
      "expected answered",
    );

    const unknown = LANGUAGE_EVAL_CASES.find((c) => c.id === "ig-unknown")!;
    expect(
      scoreAnswer(unknown, escalationMessage("ig"), { decision: "escalated", factIds: [] }).passed,
    ).toBe(true);
    expect(scoreAnswer(unknown, "Yes we do.", { decision: "escalated", factIds: [] }).passed).toBe(false);
    expect(
      scoreAnswer(unknown, escalationMessage("ig"), { decision: "answered", factIds: [] }).failures.join(" "),
    ).toContain("expected escalated");
  });

  test("pass rates aggregate per language", () => {
    const results = LANGUAGE_EVAL_CASES.map((testCase) => ({
      testCase,
      passed: testCase.id !== "pcm-unknown",
    }));
    const rates = passRatesByLanguage(results);
    expect(rates.map((r) => r.language)).toEqual(["pcm", "yo", "ha", "ig"]);
    const pcm = rates.find((r) => r.language === "pcm")!;
    expect(pcm).toMatchObject({ passed: 1, total: 2, rate: 0.5, failedIds: ["pcm-unknown"] });
    expect(rates.find((r) => r.language === "yo")?.rate).toBe(1);
  });
});
