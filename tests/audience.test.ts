import { afterEach, describe, expect, test, vi } from "vitest";
import { api, internal } from "../convex/_generated/api";
import { answerSystemPrompt, decideSystemPrompt, escalationMessage } from "../convex/lib/answerCore";
import {
  PROACTIVITY_MODES,
  PROACTIVITY_RULES,
  detectIntentFallback,
  detectLanguageFallback,
  normalizePersona,
  proactivityGuidance,
  resolveAudience,
} from "../convex/lib/audience";
import { addMember, asUser, createUser, createWorkspaceFor, setup } from "./helpers";

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

const VECTOR = [1, ...new Array<number>(1535).fill(0)];
// convex-test returns cosine similarity in _score, while retrieval treats _score as a distance.
const QUERY_VECTOR = [0.3, Math.sqrt(1 - 0.09), ...new Array<number>(1534).fill(0)];

describe("T7.5 audience sense helpers", () => {
  test("language fallback detects Pidgin, Yoruba, Hausa and Igbo cues and defaults to English", () => {
    expect(detectLanguageFallback("Abeg how much be delivery?")).toBe("pcm");
    expect(detectLanguageFallback("Ṣé mo lè dá ọjà pada?")).toBe("yo");
    expect(detectLanguageFallback("Nawa ne kuɗin isarwa zuwa Legas?")).toBe("ha");
    expect(detectLanguageFallback("Kedu mgbe unu na-emeghe?")).toBe("ig");
    expect(detectLanguageFallback("How much is delivery?")).toBe("en");
  });

  test("intent fallback classifies common customer messages", () => {
    expect(detectIntentFallback("I want to buy two bags, where do I pay?")).toBe("ready_to_buy");
    expect(detectIntentFallback("This is terrible, I want a refund now")).toBe("complaint");
    expect(detectIntentFallback("My order arrived damaged")).toBe("support");
    expect(detectIntentFallback("How much is delivery to Ikeja?")).toBe("price_check");
    expect(detectIntentFallback("Do you have size 42 in stock?")).toBe("browse");
    expect(detectIntentFallback("Hello")).toBe("other");
  });

  test("normalizePersona maps free-form labels to stable personas", () => {
    expect(normalizePersona("price-sensitive")).toBe("browser");
    expect(normalizePersona("ready to buy")).toBe("buyer");
    expect(normalizePersona("angry returning customer")).toBe("upset");
    expect(normalizePersona("existing customer")).toBe("customer");
    expect(normalizePersona("new visitor")).toBe("visitor");
    expect(normalizePersona("unknown")).toBe("other");
    expect(normalizePersona("")).toBe("other");
    expect(normalizePersona("wholesale partner")).toBe("wholesale partner");
  });

  test("resolveAudience keeps concrete model values and fills unknown fields with fallbacks", () => {
    const concrete = resolveAudience("How much be delivery?", {
      answerable: true,
      factIds: ["f1"],
      intent: "price_check",
      persona: "price-sensitive",
      language: "pcm",
    });
    expect(concrete).toEqual({ intent: "price_check", persona: "browser", language: "pcm" });

    const sparse = resolveAudience("Abeg how much be delivery?", {
      answerable: false,
      factIds: [],
      intent: "other",
      persona: "unknown",
      language: "other",
    });
    expect(sparse).toEqual({ intent: "price_check", persona: "browser", language: "pcm" });

    const noDecide = resolveAudience("This is terrible, I want a refund now", null);
    expect(noDecide).toEqual({ intent: "complaint", persona: "upset", language: "en" });

    const uncertain = resolveAudience("Hello there", {
      answerable: false,
      factIds: [],
      intent: "other",
      persona: "unknown",
      language: "other",
    });
    expect(uncertain).toEqual({ intent: "other", persona: "visitor", language: "other" });
  });

  test("proactivity modes produce distinct guidance while keeping grounding rules", () => {
    expect(PROACTIVITY_MODES).toEqual(["answer", "suggest", "sell"]);
    expect(proactivityGuidance("answer")).toBe(PROACTIVITY_RULES.answer);
    expect(proactivityGuidance("unknown-mode")).toBe(PROACTIVITY_RULES.answer);
    const prompts = PROACTIVITY_MODES.map((mode) =>
      answerSystemPrompt({
        businessName: "Maison Ola",
        tone: "friendly",
        language: "en",
        proactivity: mode,
        facts: ["Delivery within Lagos costs ₦2,500."],
      }),
    );
    expect(prompts[0]).toContain("Answer the question only. Do not add extra offers.");
    expect(prompts[1]).toContain("offer one relevant next step only when a fact supports it");
    expect(prompts[2]).toContain("Never pressure, discount, or promise stock");
    expect(new Set(prompts).size).toBe(3);
    for (const prompt of prompts) {
      expect(prompt).toContain("Answer only from the numbered facts");
      expect(prompt).toContain("Never invent prices");
    }
    expect(decideSystemPrompt()).toContain("persona is one of visitor, browser, buyer, customer, upset, other");
  });
});

async function seedAudienceBot(t: ReturnType<typeof setup>, proactivity: "answer" | "suggest" | "sell") {
  await t.mutation(internal.seed.seed, {});
  const owner = await createUser(t, "amaka@example.com");
  const viewer = await createUser(t, "chi@example.com");
  const workspaceId = await createWorkspaceFor(t, owner, "Maison Ola");
  const botId = await asUser(t, owner).mutation(api.bots.create, {
    workspaceId: workspaceId as never,
    name: "Maison Ola Assistant",
  });
  await addMember(t, workspaceId, viewer, "viewer");
  await asUser(t, owner).mutation(api.bots.updateProactivity, { botId: botId as never, proactivity });
  const factId = await t.run(async (ctx) =>
    ctx.db.insert("facts", {
      botId: botId as never,
      workspaceId: workspaceId as never,
      category: "delivery",
      statement: "Delivery within Lagos costs ₦2,500.",
      origin: "manual",
      status: "confirmed",
      confidence: 1,
      embedding: VECTOR,
    }),
  );
  return { owner, viewer, workspaceId, botId, factId };
}

function stubAnswerFetch(decidePayload: Record<string, unknown>, answerText: string) {
  const streamed: Array<{ system: string; stream: boolean }> = [];
  vi.stubGlobal(
    "fetch",
    vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (url.endsWith("/embeddings")) {
        return new Response(JSON.stringify({ data: [{ embedding: QUERY_VECTOR }], usage: { total_tokens: 3 } }), {
          status: 200,
          headers: { "content-type": "application/json" },
        });
      }
      const body = JSON.parse(String(init?.body ?? "{}")) as {
        stream?: boolean;
        messages: Array<{ role: string; content: string }>;
      };
      if (body.stream) {
        streamed.push({
          system: body.messages.find((m) => m.role === "system")?.content ?? "",
          stream: true,
        });
        const payload =
          `data: ${JSON.stringify({ choices: [{ delta: { content: answerText } }] })}\n\n` +
          "data: [DONE]\n\n";
        return new Response(payload, { status: 200, headers: { "content-type": "text/event-stream" } });
      }
      return new Response(
        JSON.stringify({ choices: [{ message: { content: JSON.stringify(decidePayload) } }] }),
        { status: 200, headers: { "content-type": "application/json" } },
      );
    }),
  );
  return streamed;
}

describe("T7.5 audience sense in the answer flow", () => {
  test("persona, language and intent are persisted and proactivity shapes the answer prompt", async () => {
    vi.stubEnv("OPENROUTER_API_KEY", "test-or");
    vi.stubEnv("ANSWER_MODEL", "test-model");
    vi.stubEnv("EMBEDDINGS_API_KEY", "test-embed");
    vi.stubEnv("EMBEDDINGS_MODEL", "test-embed-model");
    vi.stubEnv("EMBEDDINGS_API_URL", "https://embed.example/v1");
    const t = setup();
    const { owner, botId, factId } = await seedAudienceBot(t, "sell");
    const streamed = stubAnswerFetch(
      {
        answerable: true,
        factIds: [factId],
        intent: "price_check",
        persona: "price-sensitive",
        language: "pcm",
      },
      "Delivery na Lagos na ₦2,500.",
    );
    const result = await asUser(t, owner).action(api.sandbox.ask, {
      botId: botId as never,
      question: "How much be delivery for Lagos?",
    });
    expect(result).toMatchObject({
      decision: "answered",
      intent: "price_check",
      persona: "browser",
      language: "pcm",
    });
    expect(result.answer).toContain("2,500");
    expect(streamed).toHaveLength(1);
    expect(streamed[0].system).toContain("Never pressure, discount, or promise stock");
    expect(streamed[0].system).toContain("Reply in the customer's language (pcm)");

    const thread = await asUser(t, owner).query(api.sandbox.thread, { botId: botId as never });
    expect(thread.conversation).toMatchObject({ persona: "browser", language: "pcm", intent: "price_check" });
    const lastBot = [...thread.messages].reverse().find((m) => m.role === "bot");
    expect(lastBot?.meta).toMatchObject({
      decision: "answered",
      intent: "price_check",
      persona: "browser",
      language: "pcm",
    });
  });

  test("a rules escalation keeps the handoff, falls back to detected audience, and never calls the model", async () => {
    vi.stubEnv("OPENROUTER_API_KEY", "test-or");
    vi.stubEnv("ANSWER_MODEL", "test-model");
    vi.stubEnv("EMBEDDINGS_API_KEY", "test-embed");
    vi.stubEnv("EMBEDDINGS_MODEL", "test-embed-model");
    vi.stubEnv("EMBEDDINGS_API_URL", "https://embed.example/v1");
    const t = setup();
    const { owner, botId } = await seedAudienceBot(t, "answer");
    await asUser(t, owner).mutation(api.bots.updateRules, {
      botId: botId as never,
      escalateOn: ["human"],
    });
    const calls: string[] = [];
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL) => {
        const url = String(input);
        calls.push(url);
        return new Response(JSON.stringify({ data: [{ embedding: QUERY_VECTOR }] }), { status: 200 });
      }),
    );
    const result = await asUser(t, owner).action(api.sandbox.ask, {
      botId: botId as never,
      question: "Abeg I want to talk to human",
    });
    expect(result.decision).toBe("escalated");
    expect(result.answer).toBe(escalationMessage("pcm"));
    expect(result).toMatchObject({ language: "pcm", intent: "ready_to_buy", persona: "buyer" });
    expect(calls.every((url) => url.endsWith("/embeddings"))).toBe(true);
    const thread = await asUser(t, owner).query(api.sandbox.thread, { botId: botId as never });
    expect(thread.conversation).toMatchObject({ language: "pcm", intent: "ready_to_buy", persona: "buyer" });
    const lastBot = [...thread.messages].reverse().find((m) => m.role === "bot");
    expect(lastBot?.meta).toMatchObject({ decision: "escalated", language: "pcm", intent: "ready_to_buy" });
  });
});
