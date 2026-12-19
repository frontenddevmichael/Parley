import { v } from "convex/values";
import { internalMutation, internalQuery } from "./_generated/server";

export const getContext = internalQuery({
  args: { botId: v.id("bots") },
  handler: async (ctx, args) => {
    const bot = await ctx.db.get(args.botId);
    if (!bot) return null;
    const workspace = await ctx.db.get(bot.workspaceId);
    return { bot, workspaceName: workspace?.name ?? bot.name, timezone: workspace?.timezone ?? "Africa/Lagos" };
  },
});

export const recordSystemEvent = internalMutation({
  args: {
    level: v.union(v.literal("info"), v.literal("warn"), v.literal("error")),
    scope: v.string(),
    workspaceId: v.optional(v.id("workspaces")),
    message: v.string(),
  },
  handler: async (ctx, args) => {
    await ctx.db.insert("systemEvents", { ...args });
  },
});

export const notifyOwners = internalMutation({
  args: {
    workspaceId: v.id("workspaces"),
    type: v.union(
      v.literal("handoff"),
      v.literal("unanswered"),
      v.literal("conflict"),
      v.literal("stale"),
      v.literal("quota"),
      v.literal("digest"),
      v.literal("channel"),
    ),
    title: v.string(),
    body: v.string(),
    href: v.string(),
  },
  handler: async (ctx, args) => {
    const members = await ctx.db
      .query("memberships")
      .withIndex("by_workspace", (q) => q.eq("workspaceId", args.workspaceId))
      .collect();
    const owners = members.filter((m) => m.role === "owner" || m.role === "admin");
    for (const member of owners) {
      const profile = await ctx.db
        .query("userProfiles")
        .withIndex("by_user", (q) => q.eq("userId", member.userId))
        .unique();
      const wantsInApp = profile?.notify?.inApp ?? true;
      if (!wantsInApp) continue;
      await ctx.db.insert("notifications", {
        userId: member.userId,
        workspaceId: args.workspaceId,
        type: args.type,
        title: args.title,
        body: args.body,
        href: args.href,
      });
    }
  },
});

export const createBotMessage = internalMutation({
  args: { conversationId: v.id("conversations"), botId: v.id("bots") },
  handler: async (ctx, args) => {
    return await ctx.db.insert("messages", {
      conversationId: args.conversationId,
      botId: args.botId,
      role: "bot",
      content: "",
      streaming: true,
    });
  },
});

export const patchBotMessage = internalMutation({
  args: {
    messageId: v.id("messages"),
    content: v.optional(v.string()),
    streaming: v.optional(v.boolean()),
    factIds: v.optional(v.array(v.id("facts"))),
    meta: v.optional(
      v.object({
        decision: v.optional(v.union(v.literal("answered"), v.literal("escalated"))),
        topScore: v.optional(v.number()),
        latencyMs: v.optional(v.number()),
        model: v.optional(v.string()),
        inputTokens: v.optional(v.number()),
        outputTokens: v.optional(v.number()),
        intent: v.optional(v.string()),
        persona: v.optional(v.string()),
        language: v.optional(v.string()),
      }),
    ),
  },
  handler: async (ctx, args) => {
    const patch: Record<string, unknown> = {};
    if (args.content !== undefined) patch.content = args.content;
    if (args.streaming !== undefined) patch.streaming = args.streaming;
    if (args.factIds !== undefined) patch.factIds = args.factIds;
    if (args.meta !== undefined) patch.meta = args.meta;
    await ctx.db.patch(args.messageId, patch);
  },
});

export const updateConversation = internalMutation({
  args: {
    conversationId: v.id("conversations"),
    status: v.optional(v.union(v.literal("open"), v.literal("handoff"), v.literal("owner"), v.literal("resolved"))),
    resolvedByBot: v.optional(v.boolean()),
    persona: v.optional(v.string()),
    language: v.optional(v.string()),
    intent: v.optional(v.string()),
    lastMessagePreview: v.string(),
    lastMessageAt: v.number(),
    incrementUnread: v.optional(v.boolean()),
  },
  handler: async (ctx, args) => {
    const conversation = await ctx.db.get(args.conversationId);
    if (!conversation) return;
    await ctx.db.patch(args.conversationId, {
      ...(args.status ? { status: args.status } : {}),
      ...(args.resolvedByBot !== undefined ? { resolvedByBot: args.resolvedByBot } : {}),
      ...(args.persona ? { persona: args.persona } : {}),
      ...(args.language ? { language: args.language } : {}),
      ...(args.intent ? { intent: args.intent } : {}),
      lastMessagePreview: args.lastMessagePreview.slice(0, 140),
      lastMessageAt: args.lastMessageAt,
      unreadForOwner: args.incrementUnread ? conversation.unreadForOwner + 1 : conversation.unreadForOwner,
    });
  },
});

export const markTested = internalMutation({
  args: { workspaceId: v.id("workspaces") },
  handler: async (ctx, args) => {
    const workspace = await ctx.db.get(args.workspaceId);
    if (workspace && !workspace.setup.tested) {
      await ctx.db.patch(workspace._id, { setup: { ...workspace.setup, tested: true } });
    }
  },
});

export const recordTurn = internalMutation({
  args: {
    conversationId: v.id("conversations"),
    question: v.string(),
  },
  handler: async (ctx, args) => {
    await ctx.db.insert("messages", {
      conversationId: args.conversationId,
      botId: (await ctx.db.get(args.conversationId))?.botId as never,
      role: "customer",
      content: args.question,
    });
  },
});
