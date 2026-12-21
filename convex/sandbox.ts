import { v } from "convex/values";
import { getAuthUserId } from "@convex-dev/auth/server";
import { action, mutation, query } from "./_generated/server";
import type { MutationCtx } from "./_generated/server";
import type { Id } from "./_generated/dataModel";
import { internal } from "./_generated/api";
import { requireBotAccess } from "./lib/authz";
import { AiNotConfiguredError } from "./lib/ai";

async function findSandboxConversation(ctx: { db: MutationCtx["db"] }, botId: Id<"bots">) {
  const conversations = await ctx.db
    .query("conversations")
    .withIndex("by_bot_lastMessage", (q) => q.eq("botId", botId))
    .order("desc")
    .take(30);
  return conversations.find((c) => c.channel === "sandbox" && c.status !== "resolved") ?? null;
}

export const ask = action({
  args: {
    botId: v.id("bots"),
    question: v.string(),
    persona: v.optional(v.string()),
    language: v.optional(v.string()),
  },
  handler: async (ctx, args): Promise<{ decision: string; answer: string }> => {
    const userId = await getAuthUserId(ctx);
    if (!userId) throw new Error("Sign in to continue.");
    const question = args.question.trim();
    if (!question) throw new Error("Type a customer question first.");
    if (question.length > 2000) throw new Error("Keep the question under 2000 characters.");
    await ctx.runQuery(internal.sandboxInternal.prepare, { botId: args.botId, userId, question });
    const { conversationId, workspaceId }: { conversationId: Id<"conversations">; workspaceId: Id<"workspaces"> } =
      await ctx.runMutation(internal.sandboxInternal.startTurn, {
      botId: args.botId,
      question,
      persona: args.persona,
      language: args.language,
    });
    try {
      const result = await ctx.runAction(internal.answer.respond, { botId: args.botId, question, conversationId });
      await ctx.runMutation(internal.answerInternal.markTested, { workspaceId });
      return result;
    } catch (error) {
      const raw = error instanceof Error ? error.message : "";
      const message =
        error instanceof AiNotConfiguredError || /AI is not configured/i.test(raw)
          ? "AI is not configured yet. Add the AI keys in Convex settings, then try again."
          : "The answer could not be generated. Check the AI settings, then try again.";
      await ctx.runMutation(internal.sandboxInternal.failLastBotMessage, { conversationId, message });
      return { decision: "escalated", answer: message };
    }
  },
});

export const thread = query({
  args: { botId: v.id("bots") },
  handler: async (ctx, args) => {
    await requireBotAccess(ctx, args.botId, "viewer");
    const conversations = await ctx.db
      .query("conversations")
      .withIndex("by_bot_lastMessage", (q) => q.eq("botId", args.botId))
      .order("desc")
      .take(20);
    const conversation = conversations.find((c) => c.channel === "sandbox" && c.status !== "resolved") ?? null;
    if (!conversation) return { conversation: null, messages: [] };
    const messages = await ctx.db
      .query("messages")
      .withIndex("by_conversation", (q) => q.eq("conversationId", conversation._id))
      .order("asc")
      .collect();
    const out = [];
    for (const message of messages) {
      const facts = [];
      for (const factId of message.factIds ?? []) {
        const fact = await ctx.db.get(factId);
        if (fact) facts.push({ _id: fact._id, statement: fact.statement });
      }
      out.push({
        _id: message._id,
        role: message.role,
        content: message.content,
        streaming: message.streaming ?? false,
        meta: message.meta ?? null,
        facts,
      });
    }
    return {
      conversation: {
        _id: conversation._id,
        persona: conversation.persona ?? null,
        language: conversation.language ?? null,
        intent: conversation.intent ?? null,
        status: conversation.status,
      },
      messages: out,
    };
  },
});

export const reset = mutation({
  args: { botId: v.id("bots") },
  handler: async (ctx, args) => {
    await requireBotAccess(ctx, args.botId, "editor");
    const conversation = await findSandboxConversation(ctx, args.botId);
    if (conversation) await ctx.db.patch(conversation._id, { status: "resolved" });
  },
});

export const cases = query({
  args: { botId: v.id("bots") },
  handler: async (ctx, args) => {
    await requireBotAccess(ctx, args.botId, "viewer");
    const rows = await ctx.db
      .query("sandboxCases")
      .withIndex("by_bot", (q) => q.eq("botId", args.botId))
      .collect();
    return rows.map((row) => ({
      _id: row._id,
      question: row.question,
      expectContains: row.expectContains ?? [],
      expectEscalation: row.expectEscalation ?? null,
      lastResult: row.lastResult ?? null,
    }));
  },
});

export const saveCase = mutation({
  args: {
    botId: v.id("bots"),
    question: v.string(),
    expectContains: v.optional(v.array(v.string())),
    expectEscalation: v.optional(v.boolean()),
  },
  handler: async (ctx, args) => {
    await requireBotAccess(ctx, args.botId, "editor");
    const question = args.question.trim();
    if (!question) throw new Error("The test case needs a question.");
    return await ctx.db.insert("sandboxCases", {
      botId: args.botId,
      question,
      expectContains: args.expectContains?.map((s) => s.trim()).filter(Boolean),
      expectEscalation: args.expectEscalation,
    });
  },
});

export const deleteCase = mutation({
  args: { caseId: v.id("sandboxCases") },
  handler: async (ctx, args) => {
    const row = await ctx.db.get(args.caseId);
    if (!row) return;
    await requireBotAccess(ctx, row.botId, "editor");
    await ctx.db.delete(row._id);
  },
});

export const runCases = action({
  args: { botId: v.id("bots") },
  handler: async (ctx, args): Promise<Array<{ caseId: string; passed: boolean; answer: string }>> => {
    const userId = await getAuthUserId(ctx);
    if (!userId) throw new Error("Sign in to continue.");
    await ctx.runQuery(internal.sandboxInternal.prepare, { botId: args.botId, userId, question: "test" });
    const rows: Array<{ _id: Id<"sandboxCases">; question: string; expectContains?: string[]; expectEscalation?: boolean }> =
      await ctx.runQuery(internal.sandboxInternal.listCasesInternal, { botId: args.botId });
    const results = [];
    for (const row of rows) {
      let passed = false;
      let answer = "";
      try {
        const result = await ctx.runAction(internal.answer.respond, {
          botId: args.botId,
          question: row.question,
        });
        answer = result.answer;
        const containsOk =
          (row.expectContains ?? []).length === 0 ||
          (row.expectContains ?? []).every((part) => answer.toLowerCase().includes(part.toLowerCase()));
        const escalationOk =
          row.expectEscalation === undefined ||
          (row.expectEscalation === true ? result.decision === "escalated" : result.decision === "answered");
        passed = containsOk && escalationOk;
      } catch (error) {
        answer = error instanceof Error ? error.message : "The case could not run.";
      }
      await ctx.runMutation(internal.sandboxInternal.setCaseResult, { caseId: row._id, passed, answer });
      results.push({ caseId: row._id, passed, answer });
    }
    return results;
  },
});
