import type { FactCategory } from "./validators";

export const INTERVIEW_CATEGORIES: FactCategory[] = [
  "pricing",
  "delivery",
  "returns",
  "hours",
  "location",
  "contact",
];

export type StarterQuestion = { category: FactCategory; question: string };

export function computeCoverage(confirmedCategories: string[]): Record<string, boolean> {
  const coverage: Record<string, boolean> = {};
  for (const category of INTERVIEW_CATEGORIES) {
    coverage[category] = confirmedCategories.includes(category);
  }
  return coverage;
}

export function nextQuestion(
  starterQuestions: StarterQuestion[],
  confirmedCategories: string[],
  askedCategories: string[],
): StarterQuestion | null {
  const coverage = computeCoverage(confirmedCategories);
  const remaining = starterQuestions.filter(
    (q) => !coverage[q.category] && !askedCategories.includes(q.category),
  );
  return remaining[0] ?? null;
}

export function parseInterviewResult(raw: string): {
  extracted: Array<{ category: FactCategory; statement: string }>;
  next: { question: string; chips: string[]; category: FactCategory } | null;
} | null {
  let parsed: unknown;
  try {
    const trimmed = raw.trim();
    const fence = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
    parsed = JSON.parse(fence ? fence[1].trim() : trimmed);
  } catch {
    return null;
  }
  if (typeof parsed !== "object" || parsed === null) return null;
  const record = parsed as Record<string, unknown>;
  const extractedRaw = Array.isArray(record.extracted) ? record.extracted : [];
  const extracted: Array<{ category: FactCategory; statement: string }> = [];
  for (const item of extractedRaw) {
    if (typeof item !== "object" || item === null) continue;
    const row = item as Record<string, unknown>;
    if (typeof row.statement !== "string" || !row.statement.trim()) continue;
    if (typeof row.category !== "string") continue;
    extracted.push({
      category: row.category as FactCategory,
      statement: row.statement.trim().slice(0, 500),
    });
  }
  let next: { question: string; chips: string[]; category: FactCategory } | null = null;
  if (typeof record.next === "object" && record.next !== null) {
    const n = record.next as Record<string, unknown>;
    if (typeof n.question === "string" && n.question.trim()) {
      const chips = Array.isArray(n.chips)
        ? n.chips.filter((c): c is string => typeof c === "string").slice(0, 4)
        : [];
      next = {
        question: n.question.trim(),
        chips,
        category: (typeof n.category === "string" ? n.category : "other") as FactCategory,
      };
    }
  }
  return { extracted, next };
}
