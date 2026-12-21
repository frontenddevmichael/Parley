import { v } from "convex/values";
import { internalMutation, internalQuery } from "./_generated/server";
import type { Id } from "./_generated/dataModel";

function normalizeDomain(value: string): string {
  return value.trim().toLowerCase().replace(/^https?:\/\//, "").replace(/\/.*$/, "").replace(/^www\./, "");
}

function originHostname(origin: string): string | null {
  try {
    return normalizeDomain(new URL(origin).hostname);
  } catch {
    return null;
  }
}

function randomToken(): string {
  const bytes = new Uint8Array(24);
  crypto.getRandomValues(bytes);
  let out = "";
  for (const b of bytes) out += b.toString(16).padStart(2, "0");
  return `ws_${out}`;
}

export const sessionForToken = internalQuery({
  args: { token: v.string() },
  handler: async (ctx, args) => {
    const session = await ctx.db
      .query("widgetSessions")
      .withIndex("by_token", (q) => q.eq("token", args.token))
      .unique();
    if (!session) return null;
    if (session.expiresAt < Date.now()) return null;
    const bot = await ctx.db.get(session.botId);
    const conversation = await ctx.db.get(session.conversationId);
    if (!bot || !conversation) return null;
    return {
      sessionId: session._id,
      botId: session.botId,
      conversationId: session.conversationId,
      workspaceId: bot.workspaceId,
      botName: bot.name,
      botStatus: bot.status,
      conversationStatus: conversation.status,
      allowedDomains: bot.widget.allowedDomains,
    };
  },
});

export const createSession = internalMutation({
  args: { publicKey: v.string(), origin: v.string() },
  handler: async (ctx, args): Promise<{ token: string; conversationId: Id<"conversations"> }> => {
    const bot = await ctx.db
      .query("bots")
      .withIndex("by_publicKey", (q) => q.eq("publicKey", args.publicKey))
      .unique();
    if (!bot) throw new Error("This assistant was not found.");
    if (bot.status !== "live") throw new Error("This assistant is not live yet.");
    const host = originHostname(args.origin);
    if (!host) throw new Error("This website is not allowed to use this widget.");
    const allowed = bot.widget.allowedDomains.map(normalizeDomain);
    if (!allowed.includes(host)) throw new Error("This website is not allowed to use this widget.");

    const now = Date.now();
    const conversationId = await ctx.db.insert("conversations", {
      botId: bot._id,
      workspaceId: bot.workspaceId,
      channel: "widget",
      visitor: { label: "Visitor" },
      status: "open",
      resolvedByBot: false,
      lastMessageAt: now,
      lastMessagePreview: "",
      unreadForOwner: 0,
    });
    const token = randomToken();
    await ctx.db.insert("widgetSessions", {
      botId: bot._id,
      token,
      conversationId,
      origin: args.origin.slice(0, 300),
      expiresAt: now + 30 * 24 * 60 * 60 * 1000,
    });
    return { token, conversationId };
  },
});

export const prepareTurn = internalMutation({
  args: {
    conversationId: v.id("conversations"),
    botId: v.id("bots"),
    text: v.string(),
    audioStorageId: v.optional(v.id("_storage")),
  },
  handler: async (ctx, args): Promise<{ mode: "answer" | "paused"; workspaceId: Id<"workspaces"> }> => {
    const conversation = await ctx.db.get(args.conversationId);
    if (!conversation || conversation.botId !== args.botId) throw new Error("Conversation not found.");
    const bot = await ctx.db.get(args.botId);
    if (!bot) throw new Error("Bot not found.");
    const now = Date.now();
    await ctx.db.insert("messages", {
      conversationId: conversation._id,
      botId: conversation.botId,
      role: "customer",
      content: args.text,
      ...(args.audioStorageId ? { audioStorageId: args.audioStorageId } : {}),
    });
    if (conversation.status === "owner" || conversation.status === "handoff") {
      await ctx.db.patch(conversation._id, {
        status: conversation.status,
        lastMessageAt: now,
        lastMessagePreview: args.text.slice(0, 140),
        unreadForOwner: conversation.unreadForOwner + 1,
      });
      return { mode: "paused", workspaceId: bot.workspaceId };
    }
    await ctx.db.patch(conversation._id, {
      status: "open",
      resolvedByBot: false,
      lastMessageAt: now,
      lastMessagePreview: args.text.slice(0, 140),
    });
    return { mode: "answer", workspaceId: bot.workspaceId };
  },
});

export const markHandoff = internalMutation({
  args: {
    conversationId: v.id("conversations"),
    message: v.string(),
  },
  handler: async (ctx, args) => {
    const conversation = await ctx.db.get(args.conversationId);
    if (!conversation) return;
    await ctx.db.insert("messages", {
      conversationId: conversation._id,
      botId: conversation.botId,
      role: "bot",
      content: args.message,
      streaming: false,
      meta: { decision: "escalated" },
    });
    await ctx.db.patch(conversation._id, {
      status: "handoff",
      resolvedByBot: false,
      lastMessageAt: Date.now(),
      lastMessagePreview: args.message.slice(0, 140),
      unreadForOwner: conversation.unreadForOwner + 1,
    });
  },
});

export const cleanupSessions = internalMutation({
  args: {},
  handler: async (ctx) => {
    const now = Date.now();
    const sessions = await ctx.db.query("widgetSessions").take(500);
    let removed = 0;
    for (const session of sessions) {
      if (session.expiresAt >= now) continue;
      await ctx.db.delete(session._id);
      removed += 1;
    }
    return { removed };
  },
});
