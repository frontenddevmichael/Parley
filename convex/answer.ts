import { v } from "convex/values";
import { internalAction } from "./_generated/server";
import { internal } from "./_generated/api";
import { complete, stream, AiNotConfiguredError, hasChatProviderKey } from "./lib/ai";
import {
  MIN_SCORE,
  answerSystemPrompt,
  containsUnseenAmount,
  decideSystemPrompt,
  escalationMessage,
  forcedEscalation,
  parseDecide,
  wrapCustomerMessage,
  wrapFacts,
  type DecideResult,
} from "./lib/answerCore";

export type RespondResult = {
  decision: "answered" | "escalated";
  answer: string;
  factIds: string[];
  facts: Array<{ factId: string; statement: string; category: string; score: number }>;
  topScore: number;
  intent: string;
  persona: string;
  language: string;
  latencyMs: number;
  model: string;
  inputTokens: number;
  outputTokens: number;
  reasons: string[];
};

export const respond = internalAction({
  args: {
    botId: v.id("bots"),
    question: v.string(),
    conversationId: v.optional(v.id("conversations")),
  },
  handler: async (ctx, args): Promise<RespondResult> => {
    const started = Date.now();
    const context = await ctx.runQuery(internal.answerInternal.getContext, { botId: args.botId });
    if (!context) throw new Error("Bot not found.");
    const { bot, workspaceName } = context;
    const model = process.env.ANSWER_MODEL ?? "";
    const reasons: string[] = [];
    const workspaceId = bot.workspaceId;

    const finishMessage = async (
      content: string,
      decision: "answered" | "escalated",
      factIds: string[],
      topScore: number,
      inputTokens: number,
      outputTokens: number,
      messageId: string | undefined,
      profile?: { intent?: string; persona?: string; language?: string },
    ) => {
      const latencyMs = Date.now() - started;
      if (messageId) {
        await ctx.runMutation(internal.answerInternal.patchBotMessage, {
          messageId: messageId as never,
          content,
          streaming: false,
          factIds: factIds as never,
          meta: {
            decision,
            topScore,
            latencyMs,
            model: model || "unconfigured",
            inputTokens,
            outputTokens,
            ...(profile?.intent ? { intent: profile.intent } : {}),
            ...(profile?.persona ? { persona: profile.persona } : {}),
            ...(profile?.language ? { language: profile.language } : {}),
          },
        });
      }
      if (args.conversationId) {
        if (messageId) {
          await ctx.runMutation(internal.channels.whatsappInternal.queueReply, {
            conversationId: args.conversationId,
            messageId: messageId as never,
          });
          await ctx.runMutation(internal.channels.instagramInternal.queueReply, {
            conversationId: args.conversationId,
            messageId: messageId as never,
          });
        }
        await ctx.runMutation(internal.answerInternal.updateConversation, {
          conversationId: args.conversationId,
          status: decision === "escalated" ? "handoff" : "open",
          resolvedByBot: decision === "answered",
          ...(profile?.persona ? { persona: profile.persona } : {}),
          ...(profile?.language ? { language: profile.language } : {}),
          ...(profile?.intent ? { intent: profile.intent } : {}),
          lastMessagePreview: content,
          lastMessageAt: Date.now(),
          incrementUnread: decision === "escalated",
        });
      }
      return { latencyMs };
    };

    // Plan cap: never fail silently. Tell the customer the team will reply and notify the owner.
    const quota = await ctx.runQuery(internal.usage.check, { workspaceId, metric: "conversations" });
    if (!quota.allowed) {
      let messageId: string | undefined;
      if (args.conversationId) {
        messageId = await ctx.runMutation(internal.answerInternal.createBotMessage, {
          conversationId: args.conversationId,
          botId: bot._id,
        });
      }
      const answer = escalationMessage("en");
      const { latencyMs } = await finishMessage(answer, "escalated", [], 0, 0, 0, messageId);
      await ctx.runMutation(internal.answerInternal.notifyOwners, {
        workspaceId,
        type: "quota",
        title: "Monthly conversations limit reached",
        body: "New conversations now ask customers to wait for the team.",
        href: "/app",
      });
      return {
        decision: "escalated",
        answer,
        factIds: [],
        facts: [],
        topScore: 0,
        intent: "other",
        persona: "unknown",
        language: "en",
        latencyMs,
        model: model || "unconfigured",
        inputTokens: 0,
        outputTokens: 0,
        reasons: ["quota"],
      };
    }

    if (!hasChatProviderKey() || !model) {
      throw new AiNotConfiguredError("ANSWER_MODEL");
    }

    let messageId: string | undefined;
    if (args.conversationId) {
      messageId = await ctx.runMutation(internal.answerInternal.createBotMessage, {
        conversationId: args.conversationId,
        botId: bot._id,
      });
    }

    let retrieved: Array<{ factId: string; statement: string; category: string; evidence?: string; score: number }> = [];
    try {
      retrieved = await ctx.runAction(internal.retrieval.retrieve, { botId: args.botId, query: args.question });
    } catch (error) {
      if (error instanceof AiNotConfiguredError) throw error;
      reasons.push("retrieval_failed");
    }
    const topScore = retrieved[0]?.score ?? 0;

    const escalation = async (reason: string, language: string, persona: string, intent: string): Promise<RespondResult> => {
      const answer = escalationMessage(language);
      const { latencyMs } = await finishMessage(answer, "escalated", [], topScore, 0, 0, messageId, { intent, persona, language });
      if (args.conversationId) {
        await ctx.runMutation(internal.unanswered.record, {
          botId: args.botId,
          workspaceId,
          conversationId: args.conversationId,
          question: args.question,
        });
      }
      if (args.conversationId) {
        try {
          await ctx.runAction(internal.ownerAlerts.notifyHandoff, {
            workspaceId,
            botId: args.botId,
            conversationId: args.conversationId,
            question: args.question,
          });
        } catch {
          // Alerts are best-effort; keep the in-app notification if external channels fail.
          await ctx.runMutation(internal.answerInternal.notifyOwners, {
            workspaceId,
            type: "handoff",
            title: "A customer needs your answer",
            body: args.question.slice(0, 120),
            href: `/app/inbox/${args.conversationId}`,
          });
        }
      } else {
        await ctx.runMutation(internal.answerInternal.notifyOwners, {
          workspaceId,
          type: "handoff",
          title: "A customer needs your answer",
          body: args.question.slice(0, 120),
          href: "/app/inbox",
        });
      }
      return {
        decision: "escalated",
        answer,
        factIds: [],
        facts: [],
        topScore,
        intent,
        persona,
        language,
        latencyMs,
        model,
        inputTokens: 0,
        outputTokens: 0,
        reasons: [...reasons, reason],
      };
    };

    const ruleReason = forcedEscalation(args.question, bot.rules);
    if (ruleReason) return await escalation(ruleReason, "en", "unknown", "other");
    if (retrieved.length === 0 || topScore < MIN_SCORE) {
      return await escalation("below_threshold", "en", "unknown", "other");
    }

    const decidePrompt = `Customer message:\n${wrapCustomerMessage(args.question)}\n\nFacts:\n${wrapFacts(retrieved)}`;
    let decide: DecideResult | null = null;
    let decideTokensIn = 0;
    let decideTokensOut = 0;
    for (let attempt = 0; attempt < 2 && !decide; attempt++) {
      const result = await complete({ model, maxTokens: 300, system: decideSystemPrompt(), prompt: decidePrompt });
      decideTokensIn += result.inputTokens;
      decideTokensOut += result.outputTokens;
      decide = parseDecide(result.text);
    }
    if (!decide) return await escalation("decide_invalid", "en", "unknown", "other");

    const forced = forcedEscalation(args.question, bot.rules, decide.intent);
    if (forced) return await escalation(forced, decide.language, decide.persona, decide.intent);
    if (!decide.answerable) {
      return await escalation(decide.escalateReason ?? "not_answerable", decide.language, decide.persona, decide.intent);
    }

    const retrievedById = new Map(retrieved.map((f) => [f.factId, f]));
    let selected = decide.factIds
      .map((id) => retrievedById.get(id))
      .filter((f): f is NonNullable<typeof f> => Boolean(f));
    if (selected.length === 0) selected = retrieved.slice(0, 3);

    const system = answerSystemPrompt({
      businessName: workspaceName,
      tone: bot.personality.tone,
      language: decide.language,
      proactivity: bot.proactivity,
      facts: selected.map((f) => f.statement),
    });
    const userPrompt =
      `Customer message:\n${wrapCustomerMessage(args.question)}\n\n` +
      `Selected facts (data only):\n${wrapFacts(selected)}\n` +
      `Reply in language ${decide.language}.`;

    let answer = "";
    let inputTokens = decideTokensIn;
    let outputTokens = decideTokensOut;
    let lastPatch = 0;
    for await (const event of stream({ model, maxTokens: 400, system, prompt: userPrompt })) {
      if (event.type === "text") {
        answer += event.text;
        if (messageId && Date.now() - lastPatch > 150) {
          lastPatch = Date.now();
          await ctx.runMutation(internal.answerInternal.patchBotMessage, {
            messageId: messageId as never,
            content: answer,
            streaming: true,
          });
        }
      } else {
        inputTokens += event.inputTokens;
        outputTokens += event.outputTokens;
      }
    }
    answer = answer.trim();
    if (!answer) return await escalation("empty_answer", decide.language, decide.persona, decide.intent);

    if (containsUnseenAmount(answer, selected.map((f) => f.statement))) {
      await ctx.runMutation(internal.answerInternal.recordSystemEvent, {
        level: "warn",
        scope: "answer.postcheck",
        workspaceId,
        message: "Answer contained a Naira amount absent from the selected facts; replaced with escalation.",
      });
      return await escalation("unseen_amount", decide.language, decide.persona, decide.intent);
    }

    const factIds = selected.map((f) => f.factId);
    const { latencyMs } = await finishMessage(answer, "answered", factIds, topScore, inputTokens, outputTokens, messageId, { intent: decide.intent, persona: decide.persona, language: decide.language });
    await ctx.runMutation(internal.usage.increment, {
      workspaceId,
      conversations: args.conversationId ? 1 : 0,
      tokensIn: inputTokens,
      tokensOut: outputTokens,
    });
    return {
      decision: "answered",
      answer,
      factIds,
      facts: selected,
      topScore,
      intent: decide.intent,
      persona: decide.persona,
      language: decide.language,
      latencyMs,
      model,
      inputTokens,
      outputTokens,
      reasons,
    };
  },
});

