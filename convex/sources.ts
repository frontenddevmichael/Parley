import { v } from "convex/values";
import { internalAction, internalMutation, internalQuery, mutation, query } from "./_generated/server";
import type { MutationCtx } from "./_generated/server";
import type { Id } from "./_generated/dataModel";
import { internal } from "./_generated/api";

async function scheduleIngest(ctx: MutationCtx, sourceId: Id<"sources">) {
  // Vitest drives the ingest action directly so scheduled work does not outlive a test.
  if (process.env.VITEST === "true") return;
  await ctx.scheduler.runAfter(0, internal.sources.run, { sourceId });
}
import { requireBotAccess } from "./lib/authz";
import { checkLimit } from "./lib/limits";

async function markSourcesAdded(ctx: MutationCtx, workspaceId: Id<"workspaces">) {
  const workspace = await ctx.db.get(workspaceId);
  if (workspace && !workspace.setup.sourcesAdded) {
    await ctx.db.patch(workspace._id, { setup: { ...workspace.setup, sourcesAdded: true } });
  }
}

export const listByBot = query({
  args: { botId: v.id("bots") },
  handler: async (ctx, args) => {
    await requireBotAccess(ctx, args.botId, "viewer");
    const sources = await ctx.db
      .query("sources")
      .withIndex("by_bot", (q) => q.eq("botId", args.botId))
      .order("desc")
      .collect();
    return sources.map((s) => ({
      _id: s._id,
      kind: s.kind,
      group: s.group,
      title: s.title,
      url: s.url,
      status: s.status,
      error: s.error,
      progress: s.progress,
      factCount: s.factCount,
      pageCount: s.pageCount,
      lastSyncedAt: s.lastSyncedAt,
      _creationTime: s._creationTime,
    }));
  },
});

export const get = query({
  args: { sourceId: v.id("sources") },
  handler: async (ctx, args) => {
    const source = await ctx.db.get(args.sourceId);
    if (!source) return null;
    const { bot, membership } = await requireBotAccess(ctx, source.botId, "viewer");
    return { source: { ...source, rawText: undefined }, botName: bot.name, role: membership.role };
  },
});

function normalizeUrl(value: string): string {
  const trimmed = value.trim();
  if (!/^https?:\/\//i.test(trimmed)) return `https://${trimmed}`;
  return trimmed;
}

export const createUrl = mutation({
  args: { botId: v.id("bots"), url: v.string() },
  handler: async (ctx, args) => {
    const { bot, membership } = await requireBotAccess(ctx, args.botId, "editor");
    const url = normalizeUrl(args.url);
    let parsed: URL;
    try {
      parsed = new URL(url);
    } catch {
      throw new Error("Enter a full website address, like yourshop.com.");
    }
    if (!parsed.hostname.includes(".")) throw new Error("Enter a full website address, like yourshop.com.");
    const pageLimit = await checkLimit(ctx, bot.workspaceId, "pagesCrawled");
    if (!pageLimit.allowed) {
      throw new Error(pageLimit.message ?? "Your plan's page limit is reached. Upgrade in Billing to crawl more pages.");
    }
    const title = parsed.hostname.replace(/^www\./, "");
    const sourceId = await ctx.db.insert("sources", {
      botId: bot._id,
      workspaceId: bot.workspaceId,
      kind: "url",
      group: "website",
      title,
      url: parsed.toString(),
      status: "queued",
      progress: { done: 0, total: 1 },
      recrawlEveryDays: 7,
    });
    await markSourcesAdded(ctx, bot.workspaceId);
    await ctx.db.insert("activity", {
      workspaceId: bot.workspaceId,
      botId: bot._id,
      actor: "owner",
      actorUserId: membership.userId,
      action: "source.created",
      targetType: "source",
      targetId: sourceId,
      summary: `Added website ${title}`,
    });
    await scheduleIngest(ctx, sourceId);
    return sourceId;
  },
});

export const createText = mutation({
  args: { botId: v.id("bots"), title: v.string(), text: v.string() },
  handler: async (ctx, args) => {
    const { bot, membership } = await requireBotAccess(ctx, args.botId, "editor");
    const title = args.title.trim();
    const text = args.text.trim();
    if (!title) throw new Error("Give this source a title.");
    if (text.length < 20) throw new Error("Paste at least a few sentences so Parley can learn from it.");
    if (text.length > 200_000) throw new Error("Paste 200,000 characters or fewer.");
    const sourceId = await ctx.db.insert("sources", {
      botId: bot._id,
      workspaceId: bot.workspaceId,
      kind: "text",
      group: "documents",
      title,
      rawText: text,
      status: "queued",
      progress: { done: 0, total: 1 },
    });
    await markSourcesAdded(ctx, bot.workspaceId);
    await ctx.db.insert("activity", {
      workspaceId: bot.workspaceId,
      botId: bot._id,
      actor: "owner",
      actorUserId: membership.userId,
      action: "source.created",
      targetType: "source",
      targetId: sourceId,
      summary: `Added text source ${title}`,
    });
    await scheduleIngest(ctx, sourceId);
    return sourceId;
  },
});

export const generateUploadUrl = mutation({
  args: { botId: v.id("bots") },
  handler: async (ctx, args) => {
    await requireBotAccess(ctx, args.botId, "editor");
    return await ctx.storage.generateUploadUrl();
  },
});

export const createFile = mutation({
  args: {
    botId: v.id("bots"),
    title: v.string(),
    storageId: v.id("_storage"),
    mime: v.string(),
    kind: v.union(v.literal("file"), v.literal("image")),
  },
  handler: async (ctx, args) => {
    const { bot, membership } = await requireBotAccess(ctx, args.botId, "editor");
    const title = args.title.trim() || "Uploaded file";
    const sourceId = await ctx.db.insert("sources", {
      botId: bot._id,
      workspaceId: bot.workspaceId,
      kind: args.kind,
      group: "documents",
      title,
      storageId: args.storageId,
      mime: args.mime,
      status: "queued",
      progress: { done: 0, total: 1 },
    });
    await markSourcesAdded(ctx, bot.workspaceId);
    await ctx.db.insert("activity", {
      workspaceId: bot.workspaceId,
      botId: bot._id,
      actor: "owner",
      actorUserId: membership.userId,
      action: "source.created",
      targetType: "source",
      targetId: sourceId,
      summary: `Added file ${title}`,
    });
    await scheduleIngest(ctx, sourceId);
    return sourceId;
  },
});

export const refresh = mutation({
  args: { sourceId: v.id("sources") },
  handler: async (ctx, args) => {
    const source = await ctx.db.get(args.sourceId);
    if (!source) throw new Error("Source not found.");
    await requireBotAccess(ctx, source.botId, "editor");
    if (source.kind === "interview" || source.kind === "learned") {
      throw new Error("This source comes from conversations or the interview and cannot be refreshed.");
    }
    if (source.kind === "url") {
      const pageLimit = await checkLimit(ctx, source.workspaceId, "pagesCrawled");
      if (!pageLimit.allowed) {
        throw new Error(pageLimit.message ?? "Your plan's page limit is reached. Upgrade in Billing to crawl more pages.");
      }
    }
    await ctx.db.patch(source._id, {
      status: "queued",
      error: undefined,
      progress: { done: 0, total: 1 },
    });
    await scheduleIngest(ctx, source._id);
  },
});

export const remove = mutation({
  args: { sourceId: v.id("sources") },
  handler: async (ctx, args) => {
    const source = await ctx.db.get(args.sourceId);
    if (!source) throw new Error("Source not found.");
    const { membership } = await requireBotAccess(ctx, source.botId, "editor");
    const facts = await ctx.db
      .query("facts")
      .withIndex("by_source", (q) => q.eq("sourceId", source._id))
      .collect();
    for (const fact of facts) {
      if (fact.status === "pending" || fact.status === "conflict") await ctx.db.delete(fact._id);
    }
    if (source.storageId) await ctx.storage.delete(source.storageId).catch(() => undefined);
    await ctx.db.delete(source._id);
    await ctx.db.insert("activity", {
      workspaceId: source.workspaceId,
      botId: source.botId,
      actor: "owner",
      actorUserId: membership.userId,
      action: "source.removed",
      targetType: "source",
      targetId: source._id,
      summary: `Removed source ${source.title}`,
    });
  },
});

export const setStatus = internalMutation({
  args: {
    sourceId: v.id("sources"),
    status: v.union(v.literal("queued"), v.literal("processing"), v.literal("ready"), v.literal("failed")),
    error: v.optional(v.string()),
    progress: v.optional(v.object({ done: v.number(), total: v.number() })),
    factCount: v.optional(v.number()),
    pageCount: v.optional(v.number()),
    lastSyncedAt: v.optional(v.number()),
    contentHash: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const source = await ctx.db.get(args.sourceId);
    if (!source) return;
    await ctx.db.patch(args.sourceId, {
      status: args.status,
      ...(args.error !== undefined ? { error: args.error } : {}),
      ...(args.progress !== undefined ? { progress: args.progress } : {}),
      ...(args.factCount !== undefined ? { factCount: args.factCount } : {}),
      ...(args.pageCount !== undefined ? { pageCount: args.pageCount } : {}),
      ...(args.lastSyncedAt !== undefined ? { lastSyncedAt: args.lastSyncedAt } : {}),
      ...(args.contentHash !== undefined ? { contentHash: args.contentHash } : {}),
    });
    if (args.status === "ready") await markSourcesAdded(ctx, source.workspaceId);
  },
});

export const getInternal = internalQuery({
  args: { sourceId: v.id("sources") },
  handler: async (ctx, args) => {
    return await ctx.db.get(args.sourceId);
  },
});

export const run = internalAction({
  args: { sourceId: v.id("sources") },
  handler: async (ctx, args): Promise<void> => {
    const source = await ctx.runQuery(internal.sources.getInternal, { sourceId: args.sourceId });
    if (!source) return;
    await ctx.runMutation(internal.sources.setStatus, {
      sourceId: args.sourceId,
      status: "processing",
      error: undefined,
      progress: { done: 0, total: 1 },
    });
    try {
      await ctx.runAction(internal.ingest.extract.extractSource, { sourceId: args.sourceId });
    } catch (error) {
      const message = error instanceof Error ? error.message : "We could not read this source.";
      await ctx.runMutation(internal.sources.setStatus, {
        sourceId: args.sourceId,
        status: "failed",
        error: message,
      });
    }
  },
});

/** Hourly: queue URL sources whose recrawl window has passed. */
export const refreshDue = internalMutation({
  args: {},
  handler: async (ctx) => {
    const now = Date.now();
    const day = 24 * 60 * 60 * 1000;
    const bots = await ctx.db.query("bots").take(200);
    let queued = 0;
    for (const bot of bots) {
      const rows = await ctx.db
        .query("sources")
        .withIndex("by_bot_group", (q) => q.eq("botId", bot._id).eq("group", "website"))
        .take(50);
      for (const source of rows) {
        if (source.kind !== "url" || source.status === "processing" || source.status === "queued") continue;
        const windowDays = source.recrawlEveryDays ?? 7;
        const dueAt = source.nextSyncAt ?? (source.lastSyncedAt ? source.lastSyncedAt + windowDays * day : 0);
        if (dueAt > now) continue;
        await ctx.db.patch(source._id, {
          status: "queued",
          error: undefined,
          progress: { done: 0, total: 1 },
          nextSyncAt: now + windowDays * day,
        });
        await scheduleIngest(ctx, source._id);
        queued += 1;
      }
    }
    return { queued };
  },
});
