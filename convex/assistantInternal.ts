import { v } from "convex/values";
import { internalMutation, internalQuery } from "./_generated/server";
import type { Id } from "./_generated/dataModel";
import { requireMemberForUser } from "./lib/authz";

export const workspaceBasic = internalQuery({
  args: { workspaceId: v.id("workspaces") },
  handler: async (ctx, args) => {
    const workspace = await ctx.db.get(args.workspaceId);
    if (!workspace) return null;
    return { _id: workspace._id, name: workspace.name, timezone: workspace.timezone };
  },
});

export const allWorkspaces = internalQuery({
  args: {},
  handler: async (ctx) => {
    const rows = await ctx.db.query("workspaces").take(100);
    return rows.map((workspace) => ({ _id: workspace._id, name: workspace.name, timezone: workspace.timezone }));
  },
});

export const firstBotId = internalQuery({
  args: { workspaceId: v.id("workspaces") },
  handler: async (ctx, args) => {
    const bot = await ctx.db
      .query("bots")
      .withIndex("by_workspace", (q) => q.eq("workspaceId", args.workspaceId))
      .first();
    return bot?._id ?? null;
  },
});

export const prepare = internalQuery({
  args: { workspaceId: v.id("workspaces"), userId: v.id("users"), message: v.string() },
  handler: async (ctx, args) => {
    const { workspace, role } = await requireMemberForUser(ctx, args.workspaceId, args.userId, "viewer");
    const bots = await ctx.db
      .query("bots")
      .withIndex("by_workspace", (q) => q.eq("workspaceId", workspace._id))
      .take(20);
    const weekAgo = Date.now() - 7 * 24 * 60 * 60 * 1000;
    const convs = await ctx.db
      .query("conversations")
      .withIndex("by_workspace_lastMessage", (q) => q.eq("workspaceId", workspace._id))
      .order("desc")
      .take(100);
    const real = convs.filter((c) => c.channel !== "sandbox" && c._creationTime >= weekAgo);
    let handoffs = 0;
    let resolvedByBot = 0;
    const questionRows: Array<{ question: string; answered: boolean; at: number }> = [];
    let lastHandoff: { conversationId: string; preview: string; messages: Array<{ role: string; content: string }>; at?: number } | null = null;
    for (const conversation of real) {
      if (conversation.resolvedByBot) resolvedByBot += 1;
      if (conversation.status === "handoff" || conversation.status === "owner") handoffs += 1;
      const messages = await ctx.db
        .query("messages")
        .withIndex("by_conversation", (q) => q.eq("conversationId", conversation._id))
        .order("asc")
        .take(40);
      for (let i = 0; i < messages.length; i++) {
        const m = messages[i];
        if (m.role !== "customer") continue;
        const nextBot = messages.slice(i + 1).find((x) => x.role === "bot");
        questionRows.push({ question: m.content.slice(0, 160), answered: nextBot?.meta?.decision === "answered", at: m._creationTime });
      }
      if (conversation.status === "handoff" || conversation.status === "owner") {
        if (!lastHandoff || conversation.lastMessageAt > (lastHandoff.at ?? 0)) {
          const customerMsg = messages.filter((m) => m.role === "customer").slice(-1)[0];
          const botMsg = messages.filter((m) => m.role === "bot").slice(-1)[0];
          lastHandoff = {
            conversationId: conversation._id,
            preview: conversation.lastMessagePreview,
            at: conversation.lastMessageAt,
            messages: [
              ...(customerMsg ? [{ role: "customer", content: customerMsg.content.slice(0, 200) }] : []),
              ...(botMsg ? [{ role: "bot", content: botMsg.content.slice(0, 200) }] : []),
            ],
          };
        }
      }
    }
    const groups = new Map<string, { question: string; answered: number; unanswered: number }>();
    for (const row of questionRows) {
      const key = row.question.trim().toLowerCase();
      const g = groups.get(key) ?? { question: row.question.trim(), answered: 0, unanswered: 0 };
      if (row.answered) g.answered += 1;
      else g.unanswered += 1;
      groups.set(key, g);
    }
    const topQuestions = [...groups.values()]
      .map((g) => ({ ...g, count: g.answered + g.unanswered }))
      .sort((a, b) => b.count - a.count)
      .slice(0, 8);
    const unansweredRows = await ctx.db
      .query("unansweredQuestions")
      .withIndex("by_workspace_status", (q) => q.eq("workspaceId", workspace._id).eq("status", "open"))
      .take(20);
    const unanswered = [];
    for (const row of unansweredRows) {
      const bot = await ctx.db.get(row.botId);
      unanswered.push({
        _id: row._id,
        botId: row.botId,
        botName: bot?.name ?? "Assistant",
        question: row.question,
        count: row.count,
      });
    }
    const words = args.message.toLowerCase().split(/\s+/).filter((w) => w.length > 2);
    const facts = [];
    for (const bot of bots.slice(0, 5)) {
      const confirmed = await ctx.db
        .query("facts")
        .withIndex("by_bot_status", (q) => q.eq("botId", bot._id).eq("status", "confirmed"))
        .take(60);
      for (const fact of confirmed) {
        const hay = fact.statement.toLowerCase();
        const score = words.filter((w) => hay.includes(w)).length;
        facts.push({ factId: fact._id, botId: bot._id, statement: fact.statement, category: fact.category, score });
      }
    }
    facts.sort((a, b) => b.score - a.score || a.statement.localeCompare(b.statement));
    return {
      role,
      workspaceName: workspace.name,
      bots: bots.map((b) => ({ botId: b._id, name: b.name, tone: b.personality.tone })),
      overview: {
        rangeDays: 7,
        conversations: real.length,
        resolvedByBot,
        handoffs,
        unansweredOpen: unanswered.length,
        topQuestions,
      },
      unanswered,
      facts: facts.slice(0, 12),
      lastHandoff,
    };
  },
});

export const saveMessage = internalMutation({
  args: {
    workspaceId: v.id("workspaces"),
    userId: v.id("users"),
    threadId: v.optional(v.id("assistantThreads")),
    role: v.union(v.literal("user"), v.literal("assistant")),
    content: v.string(),
    pendingAction: v.optional(
      v.object({
        tool: v.string(),
        args: v.any(),
        summary: v.string(),
        state: v.union(v.literal("proposed"), v.literal("applied"), v.literal("dismissed")),
      }),
    ),
  },
  handler: async (ctx, args) => {
    const messageId = await ctx.db.insert("assistantMessages", {
      workspaceId: args.workspaceId,
      userId: args.userId,
      ...(args.threadId ? { threadId: args.threadId } : {}),
      role: args.role,
      content: args.content,
      ...(args.pendingAction ? { pendingAction: args.pendingAction } : {}),
    });
    if (args.threadId) {
      await ctx.db.patch(args.threadId, { updatedAt: Date.now() });
    }
    return messageId;
  },
});

/**
 * Returns the thread an ask belongs to: the given one when it belongs to the
 * user, else the newest one, else a fresh one titled from the first message.
 */
export const ensureThread = internalMutation({
  args: {
    workspaceId: v.id("workspaces"),
    userId: v.id("users"),
    threadId: v.optional(v.id("assistantThreads")),
    firstMessage: v.string(),
  },
  handler: async (ctx, args) => {
    const title = args.firstMessage.trim().slice(0, 60) || "New chat";
    let threadId: Id<"assistantThreads"> | null = null;
    if (args.threadId) {
      const given = await ctx.db.get(args.threadId);
      if (given && given.userId === args.userId && given.workspaceId === args.workspaceId) threadId = given._id;
    }
    if (!threadId) {
      const latest = await ctx.db
        .query("assistantThreads")
        .withIndex("by_workspace_user", (q) => q.eq("workspaceId", args.workspaceId).eq("userId", args.userId))
        .order("desc")
        .first();
      threadId = latest?._id ?? null;
    }
    if (threadId) {
      const row = await ctx.db.get(threadId);
      if (row?.title === "New chat") await ctx.db.patch(threadId, { title, updatedAt: Date.now() });
      return threadId;
    }
    return await ctx.db.insert("assistantThreads", {
      workspaceId: args.workspaceId,
      userId: args.userId,
      title,
      updatedAt: Date.now(),
    });
  },
});

/** Light authz for actions (they have no db): throws unless the user is an editor. */
export const authorizeEditor = internalQuery({
  args: { workspaceId: v.id("workspaces"), userId: v.id("users") },
  handler: async (ctx, args) => {
    const membership = await requireMemberForUser(ctx, args.workspaceId, args.userId, "editor");
    return membership.role;
  },
});

export const recordSystemEvent = internalMutation({
  args: { scope: v.string(), workspaceId: v.optional(v.id("workspaces")), message: v.string() },
  handler: async (ctx, args) => {
    await ctx.db.insert("systemEvents", {
      level: "warn",
      scope: args.scope,
      workspaceId: args.workspaceId,
      message: args.message.slice(0, 300),
    });
  },
});
