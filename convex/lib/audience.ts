/**
 * Audience Sense helpers: normalise the decide step's persona/language/intent
 * output and provide deterministic fallbacks when the model is unsure or no
 * decide step ran (rules escalation, below-threshold handoff).
 */
import type { DecideResult } from "./answerCore";

export type Intent = DecideResult["intent"];
export type Language = DecideResult["language"];
export type ProactivityMode = "answer" | "suggest" | "sell";

export const PROACTIVITY_MODES: ProactivityMode[] = ["answer", "suggest", "sell"];

export const PROACTIVITY_RULES: Record<ProactivityMode, string> = {
  answer: "Answer the question only. Do not add extra offers.",
  suggest: "After answering, offer one relevant next step only when a fact supports it.",
  sell: "When the customer is ready to buy or asks a price and a fact supports it, offer the next step. Never pressure, discount, or promise stock.",
};

export function proactivityGuidance(mode: ProactivityMode | string): string {
  return PROACTIVITY_RULES[(mode as ProactivityMode) ?? "answer"] ?? PROACTIVITY_RULES.answer;
}

export const PERSONA_LABELS: Record<string, string> = {
  visitor: "New visitor",
  browser: "Browsing",
  buyer: "Ready to buy",
  customer: "Existing customer",
  upset: "Upset customer",
  other: "Other",
};

export const INTENT_LABELS: Record<string, string> = {
  browse: "Browsing",
  price_check: "Checking a price",
  ready_to_buy: "Ready to buy",
  support: "Needs support",
  complaint: "Complaint",
  other: "Other",
};

export const LANGUAGE_LABELS: Record<string, string> = {
  en: "English",
  pcm: "Nigerian Pidgin",
  yo: "Yoruba",
  ha: "Hausa",
  ig: "Igbo",
  other: "Other",
};

/** Map free-form persona labels to a small stable set for UI and prompts. */
export function normalizePersona(value: string | null | undefined): string {
  const lower = (value ?? "").trim().toLowerCase();
  if (!lower || lower === "unknown") return "other";
  if (/upset|angry|complain/.test(lower)) return "upset";
  if (/buy|purchase|ready/.test(lower)) return "buyer";
  if (/support|existing|customer|return/.test(lower)) return "customer";
  if (/browse|price|shopper|window/.test(lower)) return "browser";
  if (/visit|new/.test(lower)) return "visitor";
  if (/other/.test(lower)) return "other";
  return lower.slice(0, 40);
}

const YORUBA_DIACRITIC = new RegExp("(?:\\u1E63|\\u1ECD|\\u1EB9|\\u0144|\\u0301|\\u0300)");
const IGBO_DIACRITIC = new RegExp("(?:\\u1ECB|\\u1EE5|\\u1ECD|\\u0144)");

/** Deterministic language cue detection, used only when the decide step is unclear. */
export function detectLanguageFallback(message: string): Language {
  const text = message.toLowerCase();
  if (/\b(abeg|wetin|una|dey|sabi|oga|waka|no wahala)\b|how much be/.test(text)) return "pcm";
  if (YORUBA_DIACRITIC.test(text) || /\bmelo\b|\bẹl[oò]\b|\bọjà\b|\bpadà\b|\bní ta\b/.test(text)) return "yo";
  if (/\b(nawa|kuna|zuwa|kuɗi|yaya|ina kuke|wane lokaci)\b/.test(text)) return "ha";
  if (IGBO_DIACRITIC.test(text) || /\bkedu\b|\begoo?le\b|\bụbọchị\b|\bna-ere\b|\bmgbe\b|\bgịnị\b|\bbiko\b|\bnnyefe\b/.test(text)) return "ig";
  return "en";
}

/** Deterministic intent cues, used when the decide step is missing or returned "other". */
export function detectIntentFallback(message: string): Intent {
  const text = message.toLowerCase();
  if (/\b(complain|complaint|angry|terrible|worst|scam|fraud|refund now|useless|nonsense)\b/.test(text)) {
    return "complaint";
  }
  if (/\b(i want|i'll take|i will take|buy now|order now|checkout|proceed|send account|ready to pay|i want to buy|how do i pay|where do i pay)\b/.test(text)) {
    return "ready_to_buy";
  }
  if (/\b(problem|issue|help|not working|damaged|broken|my order|return|exchange|refund)\b/.test(text)) {
    return "support";
  }
  if (/\b(price|cost|how much|fee|charge|₦|naira|discount)\b/.test(text)) return "price_check";
  if (/\b(do you have|do you sell|what do you sell|show me|available|stock|size|colour|color)\b/.test(text)) {
    return "browse";
  }
  return "other";
}

function derivePersona(intent: Intent, message: string): string {
  if (intent === "complaint") return "upset";
  if (intent === "ready_to_buy") return "buyer";
  if (intent === "support") return "customer";
  if (intent === "price_check" || intent === "browse") return "browser";
  if (/\b(complain|angry|terrible|worst|refund)\b/i.test(message)) return "upset";
  return "visitor";
}

export type AudienceProfile = {
  intent: Intent;
  persona: string;
  language: Language;
};

/**
 * Combine the decide step's audience fields with deterministic fallbacks.
 * The decide step wins for intent and language when it gives a concrete value.
 */
export function resolveAudience(message: string, decide: DecideResult | null): AudienceProfile {
  const intent: Intent =
    decide && decide.intent !== "other" ? decide.intent : detectIntentFallback(message) === "other"
      ? (decide?.intent ?? "other")
      : detectIntentFallback(message);
  const modelPersona = decide?.persona ? normalizePersona(decide.persona) : "other";
  const persona = modelPersona !== "other" ? modelPersona : derivePersona(intent, message);
  let language: Language;
  if (decide && decide.language !== "other") {
    language = decide.language;
  } else {
    const guessed = detectLanguageFallback(message);
    language = decide ? (guessed === "en" ? "other" : guessed) : guessed;
  }
  return { intent, persona, language };
}
