import { v } from "convex/values";
import { internalMutation, internalQuery } from "./_generated/server";
import type { MutationCtx } from "./_generated/server";
import type { Id } from "./_generated/dataModel";
import { requireBotAccessForUser } from "./lib/authz";

async function findSandboxConversation(ctx: { db: MutationCtx["db"] }, botId: Id<"bots">) {
  const conversations = await ctx.db
    .query("conversations")
    .withIndex("by_bot_lastMessage", (q) => q.eq("botId", botId))
    .order("desc")
    .take(30);
  return conversations.find((c) => c.channel === "sandbox" && c.status !== "resolved") ?? null;
}

export const prepare = internalQuery({
  args: { botId: v.id("bots"), userId: v.id("users"), question: v.string() },
  handler: async (ctx, args) => {
    const { bot } = await requireBotAccessForUser(ctx, args.botId, args.userId, "viewer");
    return { bot };
  },
});

export const startTurn = internalMutation({
  args: {
    botId: v.id("bots"),
    question: v.string(),
    persona: v.optional(v.string()),
    language: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const bot = await ctx.db.get(args.botId);
    if (!bot) throw new Error("Bot not found.");
    let conversation = await findSandboxConversation(ctx, args.botId);
    const now = Date.now();
    if (!conversation) {
      const conversationId = await ctx.db.insert("conversations", {
        botId: bot._id,
        workspaceId: bot.workspaceId,
        channel: "sandbox",
        visitor: { label: args.persona || "Test customer" },
        status: "open",
        resolvedByBot: false,
        lastMessageAt: now,
        lastMessagePreview: args.question,
        unreadForOwner: 0,
      });
      conversation = await ctx.db.get(conversationId);
    }
    if (!conversation) throw new Error("Could not start a sandbox chat.");
    await ctx.db.insert("messages", {
      conversationId: conversation._id,
      botId: bot._id,
      role: "customer",
      content: args.question,
    });
    await ctx.db.patch(conversation._id, {
      lastMessageAt: now,
      lastMessagePreview: args.question.slice(0, 140),
      status: "open",
      resolvedByBot: false,
      ...(args.persona ? { persona: args.persona } : {}),
      ...(args.language ? { language: args.language } : {}),
    });
    return { conversationId: conversation._id, workspaceId: bot.workspaceId };
  },
});

export const failLastBotMessage = internalMutation({
  args: { conversationId: v.id("conversations"), message: v.string() },
  handler: async (ctx, args) => {
    const messages = await ctx.db
      .query("messages")
      .withIndex("by_conversation", (q) => q.eq("conversationId", args.conversationId))
      .order("desc")
      .take(5);
    const lastBot = messages.find((m) => m.role === "bot");
    if (lastBot) {
      await ctx.db.patch(lastBot._id, {
        content: args.message,
        streaming: false,
        meta: { decision: "escalated" },
      });
      return;
    }
    const conversation = await ctx.db.get(args.conversationId);
    if (conversation) {
      await ctx.db.insert("messages", {
        conversationId: conversation._id,
        botId: conversation.botId,
        role: "bot",
        content: args.message,
        streaming: false,
        meta: { decision: "escalated" },
      });
    }
  },
});

export const setCaseResult = internalMutation({
  args: { caseId: v.id("sandboxCases"), passed: v.boolean(), answer: v.string() },
  handler: async (ctx, args) => {
    await ctx.db.patch(args.caseId, {
      lastResult: { passed: args.passed, answer: args.answer.slice(0, 500), ranAt: Date.now() },
    });
  },
});

export const listCasesInternal = internalQuery({
  args: { botId: v.id("bots") },
  handler: async (ctx, args) => {
    const rows = await ctx.db
      .query("sandboxCases")
      .withIndex("by_bot", (q) => q.eq("botId", args.botId))
      .collect();
    return rows.map((row) => ({
      _id: row._id,
      question: row.question,
      expectContains: row.expectContains,
      expectEscalation: row.expectEscalation,
    }));
  },
});

