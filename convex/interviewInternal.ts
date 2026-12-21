import { v } from "convex/values";
import { internalMutation, internalQuery } from "./_generated/server";
import { internal } from "./_generated/api";
import { requireBotAccessForUser } from "./lib/authz";
import {
  computeCoverage,
  nextQuestion,
  type StarterQuestion,
} from "./lib/interviewCore";
import { factCategoryValidator } from "./lib/validators";

export const FALLBACK_STARTERS: StarterQuestion[] = [
  { category: "pricing", question: "How do your prices work?" },
  { category: "delivery", question: "How do customers get their orders, and what does delivery cost?" },
  { category: "returns", question: "What is your return policy?" },
  { category: "hours", question: "What are your opening hours?" },
  { category: "location", question: "Where are you located?" },
  { category: "contact", question: "How can customers reach you?" },
];

export const prepare = internalQuery({
  args: { botId: v.id("bots"), userId: v.id("users") },
  handler: async (ctx, args) => {
    await requireBotAccessForUser(ctx, args.botId, args.userId, "editor");
    return true;
  },
});

export const contextForTurn = internalQuery({
  args: { botId: v.id("bots") },
  handler: async (ctx, args) => {
    const bot = await ctx.db.get(args.botId);
    if (!bot) return null;
    const messages = await ctx.db
      .query("interviewMessages")
      .withIndex("by_bot", (q) => q.eq("botId", args.botId))
      .order("desc")
      .take(6);
    const confirmed = await ctx.db
      .query("facts")
      .withIndex("by_bot_status", (q) => q.eq("botId", args.botId).eq("status", "confirmed"))
      .collect();
    let starters = FALLBACK_STARTERS;
    if (bot.templateKey) {
      const template = await ctx.db
        .query("templates")
        .withIndex("by_key", (q) => q.eq("key", bot.templateKey as string))
        .unique();
      if (template) starters = template.starterQuestions;
    }
    const confirmedCategories = confirmed.map((f) => f.category);
    const asked = messages.filter((m) => m.role === "parley" && m.category).map((m) => m.category as string);
    return {
      bot,
      coverage: computeCoverage(confirmedCategories),
      starters,
      nextLocal: nextQuestion(starters, confirmedCategories, asked),
      lastTurns: messages.reverse().map((m) => ({ role: m.role, content: m.content })),
    };
  },
});

export const applyTurn = internalMutation({
  args: {
    botId: v.id("bots"),
    ownerMessage: v.string(),
    extracted: v.array(v.object({ category: factCategoryValidator, statement: v.string() })),
    next: v.union(
      v.null(),
      v.object({ question: v.string(), chips: v.array(v.string()), category: factCategoryValidator }),
    ),
    audioStorageId: v.optional(v.id("_storage")),
  },
  handler: async (ctx, args) => {
    const bot = await ctx.db.get(args.botId);
    if (!bot) throw new Error("Bot not found.");
    const memberships = await ctx.db
      .query("memberships")
      .withIndex("by_workspace", (q) => q.eq("workspaceId", bot.workspaceId))
      .collect();
    const owner = memberships.find((m) => m.role === "owner") ?? memberships[0];

    let interviewSource = await ctx.db
      .query("sources")
      .withIndex("by_bot_group", (q) => q.eq("botId", bot._id).eq("group", "interview"))
      .first();
    if (!interviewSource && args.extracted.length > 0) {
      const sourceId = await ctx.db.insert("sources", {
        botId: bot._id,
        workspaceId: bot.workspaceId,
        kind: "interview",
        group: "interview",
        title: "Interview answers",
        status: "ready",
        factCount: 0,
        lastSyncedAt: Date.now(),
      });
      interviewSource = await ctx.db.get(sourceId);
    }

    await ctx.db.insert("interviewMessages", {
      botId: bot._id,
      role: "owner",
      content: args.ownerMessage,
      ...(args.audioStorageId ? { audioStorageId: args.audioStorageId } : {}),
    });

    for (const fact of args.extracted) {
      const factId = await ctx.db.insert("facts", {
        botId: bot._id,
        workspaceId: bot.workspaceId,
        sourceId: interviewSource?._id,
        category: fact.category,
        statement: fact.statement,
        origin: "interview",
        status: "confirmed",
        confidence: 1,
        confirmedBy: owner?.userId,
        confirmedAt: Date.now(),
      });
      if (process.env.VITEST !== "true") {
        try {
          await ctx.scheduler.runAfter(0, internal.factEmbed.embedFact, { factId });
        } catch {
          // The fact still works from text search; the embedding fills in when the provider is reachable.
        }
      }
      await ctx.db.insert("activity", {
        workspaceId: bot.workspaceId,
        botId: bot._id,
        actor: "owner",
        actorUserId: owner?.userId,
        action: "fact.learned",
        targetType: "fact",
        targetId: factId,
        summary: `Saved from the interview: ${fact.statement}`,
      });
    }
    if (interviewSource) {
      await ctx.db.patch(interviewSource._id, {
        factCount: args.extracted.length + (interviewSource.factCount ?? 0),
      });
    }

    if (args.next) {
      await ctx.db.insert("interviewMessages", {
        botId: bot._id,
        role: "parley",
        content: args.next.question,
        chips: args.next.chips,
        category: args.next.category,
      });
    } else {
      await ctx.db.insert("interviewMessages", {
        botId: bot._id,
        role: "parley",
        content: "That covers the main topics. You can add more facts anytime from the knowledge screen.",
      });
    }
  },
});
