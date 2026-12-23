import type { FunctionReturnType } from "convex/server";
import { api } from "../../../convex/_generated/api";

export type BuilderSection = "identity" | "personality" | "rules" | "knowledge" | "widget" | "launch";

export const BUSINESS_TYPES = [
  { key: "fashion", label: "Fashion" },
  { key: "food", label: "Food" },
  { key: "beauty", label: "Beauty" },
  { key: "services", label: "Services" },
  { key: "retail", label: "Retail" },
  { key: "other", label: "Other" },
];

export const TONES = [
  { value: "friendly", label: "Friendly" },
  { value: "professional", label: "Professional" },
  { value: "playful", label: "Playful" },
  { value: "concise", label: "Concise" },
] as const;
export type Tone = (typeof TONES)[number]["value"];

export const LANGUAGES = [
  { code: "en", label: "English" },
  { code: "pcm", label: "Pidgin" },
  { code: "yo", label: "Yoruba" },
  { code: "ha", label: "Hausa" },
  { code: "ig", label: "Igbo" },
];

export const PROACTIVITY = [
  { value: "answer", label: "Answer only", hint: "Reply to what the customer asked, nothing more." },
  {
    value: "suggest",
    label: "Answer and suggest",
    hint: "Add a short helpful next step when it is in your facts.",
  },
  {
    value: "sell",
    label: "Answer and sell",
    hint: "Offer the next step from your facts when a customer is ready to buy.",
  },
] as const;
export type Proactivity = (typeof PROACTIVITY)[number]["value"];

export const DAYS = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];

export const SUGGESTED_ESCALATE = ["refund", "complaint", "speak to a person", "order status"];

export const PALETTE = ["#0E8F63", "#1A1C1E", "#B4532A", "#2F5D8A", "#7A4E9E", "#A23B3B"];

/** Sample lines so tone and proactivity show in the preview instantly. Label them as samples. */
export const SAMPLE_QUESTION = "Do you deliver to my area?";

export const TONE_SAMPLE: Record<Tone, string> = {
  friendly: "Yes, we deliver to Ikeja in 1–2 days!",
  professional: "Yes, delivery to Ikeja takes 1–2 business days.",
  playful: "Ikeja? Yes! 1–2 days and it's on your doorstep.",
  concise: "Yes. Ikeja: 1–2 days.",
};

export const PROACTIVITY_SAMPLE: Record<Proactivity, string> = {
  answer: "",
  suggest: "You can also track it from the widget.",
  sell: "Want me to reserve one for you?",
};

export type DayHours = { day: number; open: string; close: string };

export type Draft = {
  name: string;
  templateKey: string;
  tone: Tone;
  languages: string[];
  greeting: string;
  signoff: string;
  proactivity: Proactivity;
  avoidTopics: string[];
  escalateOn: string[];
  businessHours: DayHours[];
  afterHoursMessage: string;
  accent: string;
  position: "right" | "left";
  showSources: boolean;
  allowedDomains: string[];
  logoUrl: string | null;
};

export type BotData = NonNullable<FunctionReturnType<typeof api.bots.get>>;

export function toDraft(bot: BotData["bot"], logoUrl: string | null): Draft {
  return {
    name: bot.name,
    templateKey: bot.templateKey ?? "other",
    tone: bot.personality.tone,
    languages: bot.personality.languages.length > 0 ? bot.personality.languages : ["en"],
    greeting: bot.personality.greeting ?? "",
    signoff: bot.personality.signoff ?? "",
    proactivity: bot.proactivity,
    avoidTopics: bot.rules.avoidTopics ?? [],
    escalateOn: bot.rules.escalateOn ?? [],
    businessHours: bot.rules.businessHours ?? [],
    afterHoursMessage: bot.rules.afterHoursMessage ?? "",
    accent: bot.widget.accent,
    position: bot.widget.position,
    showSources: bot.widget.showSources !== false,
    allowedDomains: bot.widget.allowedDomains ?? [],
    logoUrl,
  };
}

export function isValidHex(value: string): boolean {
  return /^#[0-9a-fA-F]{6}$/.test(value);
}

export function safeAccent(value: string): string {
  return isValidHex(value) ? value : "#0E8F63";
}

/** Mirrors convex/lib/answerCore.ts forcedEscalation so the preview can warn before a real ask. */
export function ruleMatch(
  text: string,
  rules: { avoidTopics: string[]; escalateOn: string[] },
): { kind: "escalate" | "avoid"; phrase: string } | null {
  const lower = text.toLowerCase();
  for (const key of rules.escalateOn) {
    const k = key.trim().toLowerCase();
    if (k && lower.includes(k)) return { kind: "escalate", phrase: key };
  }
  for (const topic of rules.avoidTopics) {
    const t = topic.trim().toLowerCase();
    if (t && lower.includes(t)) return { kind: "avoid", phrase: topic };
  }
  return null;
}
