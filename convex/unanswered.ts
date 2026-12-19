import { v } from "convex/values";
import { internalMutation, mutation, query } from "./_generated/server";
import { internal } from "./_generated/api";
import { requireBotAccess, requireMember, requireUser } from "./lib/authz";
import { factCategoryValidator } from "./lib/validators";

export const list = query({
  args: { botId: v.id("bots") },
  handler: async (ctx, args) => {
    await requireBotAccess(ctx, args.botId, "viewer");
    const rows = await ctx.db
      .query("unansweredQuestions")
      .withIndex("by_bot_status", (q) => q.eq("botId", args.botId).eq("status", "open"))
      .collect();
    return rows.map((row) => ({
      _id: row._id,
      question: row.question,
      count: row.count,
      conversationId: row.conversationId,
      _creationTime: row._creationTime,
    }));
  },
});

export const listByWorkspace = query({
  args: { workspaceId: v.id("workspaces") },
  handler: async (ctx, args) => {
    await requireMember(ctx, args.workspaceId, "viewer");
    const rows = await ctx.db
      .query("unansweredQuestions")
      .withIndex("by_workspace_status", (q) =>
        q.eq("workspaceId", args.workspaceId).eq("status", "open"),
      )
      .order("desc")
      .take(200);
    const out = [];
    for (const row of rows) {
      const bot = await ctx.db.get(row.botId);
      out.push({
        _id: row._id,
        botId: row.botId,
        botName: bot?.name ?? "Assistant",
        conversationId: row.conversationId,
        question: row.question,
        count: row.count,
        createdAt: row._creationTime,
      });
    }
    return out;
  },
});

export const record = internalMutation({
  args: {
    botId: v.id("bots"),
    workspaceId: v.id("workspaces"),
    conversationId: v.id("conversations"),
    question: v.string(),
  },
  handler: async (ctx, args) => {
    const existing = await ctx.db
      .query("unansweredQuestions")
      .withIndex("by_bot_status", (q) => q.eq("botId", args.botId).eq("status", "open"))
      .collect();
    const normalized = args.question.trim().toLowerCase();
    const match = existing.find((row) => row.question.trim().toLowerCase() === normalized);
    if (match) {
      await ctx.db.patch(match._id, { count: match.count + 1 });
      return match._id;
    }
    return await ctx.db.insert("unansweredQuestions", {
      botId: args.botId,
      workspaceId: args.workspaceId,
      conversationId: args.conversationId,
      question: args.question.trim(),
      status: "open",
      count: 1,
    });
  },
});

export const answer = mutation({
  args: {
    questionId: v.id("unansweredQuestions"),
    answer: v.string(),
    category: v.optional(factCategoryValidator),
  },
  handler: async (ctx, args) => {
    const question = await ctx.db.get(args.questionId);
    if (!question) throw new Error("Question not found.");
    const { bot, membership } = await requireBotAccess(ctx, question.botId, "editor");
    const statement = args.answer.trim();
    if (!statement) throw new Error("Write an answer first.");
    let learnedSource = await ctx.db
      .query("sources")
      .withIndex("by_bot_group", (q) => q.eq("botId", bot._id).eq("group", "learned"))
      .first();
    if (!learnedSource) {
      const sourceId = await ctx.db.insert("sources", {
        botId: bot._id,
        workspaceId: bot.workspaceId,
        kind: "learned",
        group: "learned",
        title: "Learned from you",
        status: "ready",
        factCount: 0,
        lastSyncedAt: Date.now(),
      });
      learnedSource = await ctx.db.get(sourceId);
    }
    const factId = await ctx.db.insert("facts", {
      botId: bot._id,
      workspaceId: bot.workspaceId,
      sourceId: learnedSource?._id,
      category: args.category ?? "other",
      statement,
      origin: "learned",
      status: "confirmed",
      confidence: 1,
      confirmedBy: membership.userId,
      confirmedAt: Date.now(),
    });
    if (process.env.VITEST !== "true") {
      try {
        await ctx.scheduler.runAfter(0, internal.factEmbed.embedFact, { factId });
      } catch {
        // The fact still works from text search; the embedding fills in when the provider is reachable.
      }
    }
    await ctx.db.patch(question._id, {
      status: "answered",
      answerFactId: factId,
      answeredBy: membership.userId,
    });
    await ctx.db.insert("messages", {
      conversationId: question.conversationId,
      botId: bot._id,
      role: "owner",
      content: statement,
    });
    if (learnedSource) {
      await ctx.db.patch(learnedSource._id, { factCount: (learnedSource.factCount ?? 0) + 1 });
    }
    await ctx.db.insert("activity", {
      workspaceId: bot.workspaceId,
      botId: bot._id,
      actor: "owner",
      actorUserId: membership.userId,
      action: "fact.learned",
      targetType: "fact",
      targetId: factId,
      summary: `Answered a customer question: ${statement}`,
    });
    return factId;
  },
});

export const dismiss = mutation({
  args: { questionId: v.id("unansweredQuestions") },
  handler: async (ctx, args) => {
    const question = await ctx.db.get(args.questionId);
    if (!question) throw new Error("Question not found.");
    await requireBotAccess(ctx, question.botId, "editor");
    await ctx.db.patch(question._id, { status: "dismissed" });
  },
});

export const workspaceOpenCount = query({
  args: { workspaceId: v.id("workspaces") },
  handler: async (ctx, args) => {
    await requireMember(ctx, args.workspaceId, "viewer");
    await requireUser(ctx);
    const rows = await ctx.db
      .query("unansweredQuestions")
      .withIndex("by_workspace_status", (q) => q.eq("workspaceId", args.workspaceId).eq("status", "open"))
      .collect();
    return rows.length;
  },
});
