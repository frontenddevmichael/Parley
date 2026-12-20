import { v } from "convex/values";
import { mutation, query } from "./_generated/server";
import { requireBotAccess, requireMember } from "./lib/authz";
import { checkLimit } from "./lib/limits";
import { factCategoryValidator } from "./lib/validators";

function generatePublicKey(): string {
  const bytes = new Uint8Array(16);
  crypto.getRandomValues(bytes);
  let out = "";
  for (const b of bytes) out += b.toString(16).padStart(2, "0");
  return `pk_${out}`;
}

export const create = mutation({
  args: {
    workspaceId: v.id("workspaces"),
    name: v.string(),
    templateKey: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const { userId } = await requireMember(ctx, args.workspaceId, "editor");
    const name = args.name.trim();
    if (!name) throw new Error("Give the bot a name.");
    if (name.length > 80) throw new Error("Use 80 characters or fewer.");
    const botLimit = await checkLimit(ctx, args.workspaceId, "bots");
    if (!botLimit.allowed) {
      throw new Error(botLimit.message ?? "Your plan's bot limit is reached. Upgrade in Billing to add more.");
    }
    const botId = await ctx.db.insert("bots", {
      workspaceId: args.workspaceId,
      name,
      publicKey: generatePublicKey(),
      status: "draft",
      templateKey: args.templateKey,
      personality: {
        tone: "friendly",
        languages: ["en"],
        greeting: `Hi, welcome to ${name}. Ask me anything.`,
      },
      proactivity: "answer",
      rules: { avoidTopics: [], escalateOn: [] },
      widget: { accent: "#0E8F63", position: "right", allowedDomains: [] },
    });
    await ctx.db.insert("activity", {
      workspaceId: args.workspaceId,
      botId,
      actor: "owner",
      actorUserId: userId,
      action: "bot.created",
      targetType: "bot",
      targetId: botId,
      summary: `Created bot ${name}`,
    });
    return botId;
  },
});

export const list = query({
  args: { workspaceId: v.id("workspaces") },
  handler: async (ctx, args) => {
    await requireMember(ctx, args.workspaceId, "viewer");
    const bots = await ctx.db
      .query("bots")
      .withIndex("by_workspace", (q) => q.eq("workspaceId", args.workspaceId))
      .collect();
    const result = [];
    for (const bot of bots) {
      const facts = await ctx.db
        .query("facts")
        .withIndex("by_bot_status", (q) => q.eq("botId", bot._id).eq("status", "confirmed"))
        .collect();
      const pending = await ctx.db
        .query("facts")
        .withIndex("by_bot_status", (q) => q.eq("botId", bot._id).eq("status", "pending"))
        .collect();
      const conflicts = await ctx.db
        .query("conflicts")
        .withIndex("by_bot_status", (q) => q.eq("botId", bot._id).eq("status", "open"))
        .collect();
      const unanswered = await ctx.db
        .query("unansweredQuestions")
        .withIndex("by_bot_status", (q) => q.eq("botId", bot._id).eq("status", "open"))
        .collect();
      const channels = await ctx.db
        .query("channels")
        .withIndex("by_bot", (q) => q.eq("botId", bot._id))
        .collect();
      result.push({
        _id: bot._id,
        name: bot.name,
        status: bot.status,
        templateKey: bot.templateKey,
        factsCount: facts.length,
        pendingCount: pending.length,
        conflictsCount: conflicts.length,
        waitingCount: unanswered.length,
        channels: channels.map((c) => ({ kind: c.kind, status: c.status })),
        widgetSeen: Boolean(bot.widget.lastSeenAt),
      });
    }
    return result;
  },
});

export const get = query({
  args: { botId: v.id("bots") },
  handler: async (ctx, args) => {
    const { bot, membership } = await requireBotAccess(ctx, args.botId, "viewer");
    const pending = await ctx.db
      .query("facts")
      .withIndex("by_bot_status", (q) => q.eq("botId", bot._id).eq("status", "pending"))
      .collect();
    const conflicts = await ctx.db
      .query("conflicts")
      .withIndex("by_bot_status", (q) => q.eq("botId", bot._id).eq("status", "open"))
      .collect();
    const confirmed = await ctx.db
      .query("facts")
      .withIndex("by_bot_status", (q) => q.eq("botId", bot._id).eq("status", "confirmed"))
      .collect();
    const logoUrl = bot.widget.logoStorageId ? await ctx.storage.getUrl(bot.widget.logoStorageId) : null;
    return {
      bot,
      logoUrl,
      role: membership.role,
      counts: {
        pending: pending.length,
        conflicts: conflicts.length,
        reviewQueue: pending.length + conflicts.length,
        confirmed: confirmed.length,
      },
    };
  },
});

export const applyTemplate = mutation({
  args: { botId: v.id("bots"), templateKey: v.string() },
  handler: async (ctx, args) => {
    const { bot } = await requireBotAccess(ctx, args.botId, "editor");
    const template = await ctx.db
      .query("templates")
      .withIndex("by_key", (q) => q.eq("key", args.templateKey))
      .unique();
    if (!template) throw new Error("Unknown template.");
    await ctx.db.patch(bot._id, { templateKey: template.key });
    return { starterQuestions: template.starterQuestions };
  },
});

export const updatePersonality = mutation({
  args: {
    botId: v.id("bots"),
    tone: v.optional(v.union(v.literal("friendly"), v.literal("professional"), v.literal("playful"), v.literal("concise"))),
    languages: v.optional(v.array(v.string())),
    greeting: v.optional(v.string()),
    signoff: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const { bot } = await requireBotAccess(ctx, args.botId, "editor");
    const personality = { ...bot.personality };
    if (args.tone !== undefined) personality.tone = args.tone;
    if (args.languages !== undefined) personality.languages = args.languages;
    if (args.greeting !== undefined) personality.greeting = args.greeting;
    if (args.signoff !== undefined) personality.signoff = args.signoff;
    await ctx.db.patch(bot._id, { personality });
  },
});

export const updateRules = mutation({
  args: {
    botId: v.id("bots"),
    avoidTopics: v.optional(v.array(v.string())),
    escalateOn: v.optional(v.array(v.string())),
    afterHoursMessage: v.optional(v.string()),
    businessHours: v.optional(
      v.array(v.object({ day: v.number(), open: v.string(), close: v.string() })),
    ),
  },
  handler: async (ctx, args) => {
    const { bot } = await requireBotAccess(ctx, args.botId, "editor");
    const rules = { ...bot.rules };
    if (args.avoidTopics !== undefined) rules.avoidTopics = args.avoidTopics;
    if (args.escalateOn !== undefined) rules.escalateOn = args.escalateOn;
    if (args.afterHoursMessage !== undefined) rules.afterHoursMessage = args.afterHoursMessage;
    if (args.businessHours !== undefined) rules.businessHours = args.businessHours;
    await ctx.db.patch(bot._id, { rules });
  },
});

export const updateProactivity = mutation({
  args: {
    botId: v.id("bots"),
    proactivity: v.union(v.literal("answer"), v.literal("suggest"), v.literal("sell")),
  },
  handler: async (ctx, args) => {
    const { bot } = await requireBotAccess(ctx, args.botId, "editor");
    await ctx.db.patch(bot._id, { proactivity: args.proactivity });
  },
});

export const updateWidget = mutation({
  args: {
    botId: v.id("bots"),
    accent: v.optional(v.string()),
    position: v.optional(v.union(v.literal("right"), v.literal("left"))),
    allowedDomains: v.optional(v.array(v.string())),
    logoStorageId: v.optional(v.id("_storage")),
    showSources: v.optional(v.boolean()),
    removeLogo: v.optional(v.boolean()),
  },
  handler: async (ctx, args) => {
    const { bot } = await requireBotAccess(ctx, args.botId, "editor");
    const widget = { ...bot.widget };
    if (args.accent !== undefined) widget.accent = args.accent;
    if (args.position !== undefined) widget.position = args.position;
    if (args.allowedDomains !== undefined) {
      const domains = args.allowedDomains
        .map((d) => d.trim().toLowerCase().replace(/^https?:\/\//, "").replace(/\/.*$/, ""))
        .filter(Boolean);
      widget.allowedDomains = Array.from(new Set(domains));
    }
    if (args.logoStorageId !== undefined) widget.logoStorageId = args.logoStorageId;
    if (args.showSources !== undefined) widget.showSources = args.showSources;
    if (args.removeLogo && widget.logoStorageId) {
      await ctx.storage.delete(widget.logoStorageId);
      widget.logoStorageId = undefined;
    }
    await ctx.db.patch(bot._id, { widget });
    await ctx.db.insert("activity", {
      workspaceId: bot.workspaceId,
      botId: bot._id,
      actor: "owner",
      actorUserId: (await requireBotAccess(ctx, args.botId, "editor")).membership.userId,
      action: "widget.updated",
      targetType: "bot",
      targetId: bot._id,
      summary: "Updated the website widget settings",
    });
  },
});

export const generateLogoUploadUrl = mutation({
  args: { botId: v.id("bots") },
  handler: async (ctx, args) => {
    await requireBotAccess(ctx, args.botId, "editor");
    return await ctx.storage.generateUploadUrl();
  },
});

export const setStatus = mutation({
  args: {
    botId: v.id("bots"),
    status: v.union(v.literal("draft"), v.literal("live"), v.literal("paused")),
  },
  handler: async (ctx, args) => {
    const { bot, membership } = await requireBotAccess(ctx, args.botId, "editor");
    if (args.status === "live") {
      const confirmed = await ctx.db
        .query("facts")
        .withIndex("by_bot_status", (q) => q.eq("botId", bot._id).eq("status", "confirmed"))
        .first();
      if (!confirmed) throw new Error("Confirm at least one fact before going live.");
      if (bot.widget.allowedDomains.length === 0) {
        throw new Error("Add at least one allowed domain before going live.");
      }
    }
    await ctx.db.patch(bot._id, { status: args.status });
    if (args.status === "live" && membership.role !== "viewer") {
      const workspace = await ctx.db.get(bot.workspaceId);
      if (workspace && !workspace.setup.installed) {
        await ctx.db.patch(workspace._id, { setup: { ...workspace.setup, installed: true } });
      }
    }
    await ctx.db.insert("activity", {
      workspaceId: bot.workspaceId,
      botId: bot._id,
      actor: "owner",
      actorUserId: membership.userId,
      action: "bot.status",
      targetType: "bot",
      targetId: bot._id,
      summary: `Bot set to ${args.status}`,
    });
  },
});

export const categories = v.array(factCategoryValidator);
