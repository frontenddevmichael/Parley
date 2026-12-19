import { v } from "convex/values";
import { internalMutation, internalQuery, mutation, query } from "./_generated/server";
import { internal } from "./_generated/api";
import type { MutationCtx } from "./_generated/server";
import type { Id } from "./_generated/dataModel";
import { requireBotAccess } from "./lib/authz";
import { factCategoryValidator, type FactCategory } from "./lib/validators";

const CATEGORY_ORDER: FactCategory[] = [
  "pricing",
  "returns",
  "delivery",
  "hours",
  "products",
  "payments",
  "location",
  "contact",
  "policies",
  "other",
];

export async function logActivity(
  ctx: MutationCtx,
  args: {
    workspaceId: string;
    botId?: string;
    actor: "owner" | "parley" | "system";
    actorUserId?: string;
    action: string;
    targetType: string;
    targetId: string;
    summary: string;
    before?: unknown;
    after?: unknown;
  },
) {
  await ctx.db.insert("activity", {
    workspaceId: args.workspaceId as never,
    botId: args.botId as never,
    actor: args.actor,
    actorUserId: args.actorUserId as never,
    action: args.action,
    targetType: args.targetType,
    targetId: args.targetId,
    summary: args.summary,
    before: args.before,
    after: args.after,
  });
}

async function markReviewed(ctx: MutationCtx, botId: Id<"bots">) {
  const bot = await ctx.db.get(botId);
  if (!bot) return;
  const workspace = await ctx.db.get(bot.workspaceId);
  if (workspace && !workspace.setup.reviewed) {
    await ctx.db.patch(workspace._id, { setup: { ...workspace.setup, reviewed: true } });
  }
}

export const list = query({
  args: {
    botId: v.id("bots"),
    status: v.optional(
      v.union(
        v.literal("pending"),
        v.literal("confirmed"),
        v.literal("rejected"),
        v.literal("conflict"),
        v.literal("stale"),
      ),
    ),
    category: v.optional(factCategoryValidator),
    sourceId: v.optional(v.id("sources")),
    search: v.optional(v.string()),
    paginationOpts: v.object({ numItems: v.number(), cursor: v.union(v.string(), v.null()) }),
  },
  handler: async (ctx, args) => {
    await requireBotAccess(ctx, args.botId, "viewer");
    const search = args.search?.trim().toLowerCase();
    const category = args.category;
    const status = args.status;
    const sourceId = args.sourceId;

    if (search) {
      const results = await ctx.db
        .query("facts")
        .withSearchIndex("search_statement", (q) =>
          q.search("statement", search).eq("botId", args.botId).eq("status", status ?? "confirmed"),
        )
        .take(100);
      const filtered = results.filter(
        (f) => (!category || f.category === category) && (!sourceId || f.sourceId === sourceId),
      );
      return { items: filtered.map(publicFact), total: filtered.length, isDone: true, continueCursor: "" };
    }

    const base = sourceId
      ? ctx.db.query("facts").withIndex("by_source", (q) => q.eq("sourceId", sourceId))
      : status
        ? ctx.db.query("facts").withIndex("by_bot_status", (q) => q.eq("botId", args.botId).eq("status", status))
        : category
          ? ctx.db
              .query("facts")
              .withIndex("by_bot_category", (q) => q.eq("botId", args.botId).eq("category", category))
          : ctx.db.query("facts").withIndex("by_bot_status", (q) => q.eq("botId", args.botId));

    const page = await base.order("desc").paginate({ numItems: args.paginationOpts.numItems, cursor: args.paginationOpts.cursor });
    const items = page.page.filter((f) => {
      if (f.botId !== args.botId) return false;
      if (args.status && f.status !== args.status) return false;
      if (args.category && f.category !== args.category) return false;
      return true;
    });
    return { items: items.map(publicFact), isDone: page.isDone, continueCursor: page.continueCursor };
  },
});

function publicFact(f: {
  _id: string;
  category: FactCategory;
  statement: string;
  origin: string;
  status: string;
  confidence?: number;
  evidence?: string;
  sourceId?: string;
  supersedes?: string;
  confirmedAt?: number;
  _creationTime: number;
}) {
  return {
    _id: f._id,
    category: f.category,
    statement: f.statement,
    origin: f.origin,
    status: f.status,
    confidence: f.confidence,
    evidence: f.evidence,
    sourceId: f.sourceId,
    supersedes: f.supersedes,
    confirmedAt: f.confirmedAt,
    _creationTime: f._creationTime,
  };
}

export const get = query({
  args: { factId: v.id("facts") },
  handler: async (ctx, args) => {
    const fact = await ctx.db.get(args.factId);
    if (!fact) return null;
    const { membership } = await requireBotAccess(ctx, fact.botId, "viewer");
    const source = fact.sourceId ? await ctx.db.get(fact.sourceId) : null;
    return {
      fact: {
        _id: fact._id,
        botId: fact.botId,
        category: fact.category,
        statement: fact.statement,
        origin: fact.origin,
        status: fact.status,
        confidence: fact.confidence,
        evidence: fact.evidence,
        sourceId: fact.sourceId,
        supersedes: fact.supersedes,
        confirmedAt: fact.confirmedAt,
        _creationTime: fact._creationTime,
      },
      source: source ? { _id: source._id, title: source.title, url: source.url, group: source.group } : null,
      role: membership.role,
    };
  },
});

export const reviewQueue = query({
  args: { botId: v.id("bots") },
  handler: async (ctx, args) => {
    await requireBotAccess(ctx, args.botId, "viewer");
    const pending = await ctx.db
      .query("facts")
      .withIndex("by_bot_status", (q) => q.eq("botId", args.botId).eq("status", "pending"))
      .collect();
    const conflicts = await ctx.db
      .query("facts")
      .withIndex("by_bot_status", (q) => q.eq("botId", args.botId).eq("status", "conflict"))
      .collect();
    const all = [...conflicts, ...pending];
    const sorted = all.sort((a, b) => {
      const orderA = a.status === "conflict" ? -1 : CATEGORY_ORDER.indexOf(a.category);
      const orderB = b.status === "conflict" ? -1 : CATEGORY_ORDER.indexOf(b.category);
      if (orderA !== orderB) return orderA - orderB;
      return (a.confidence ?? 0.5) - (b.confidence ?? 0.5);
    });
    const sources = new Map<string, { title: string; url?: string; group: string }>();
    for (const fact of sorted) {
      if (fact.sourceId && !sources.has(fact.sourceId)) {
        const source = await ctx.db.get(fact.sourceId);
        if (source) sources.set(fact.sourceId, { title: source.title, url: source.url, group: source.group });
      }
    }
    return sorted.map((f) => ({
      ...publicFact(f),
      source: f.sourceId ? (sources.get(f.sourceId) ?? null) : null,
    }));
  },
});

export const confirm = mutation({
  args: { factId: v.id("facts") },
  handler: async (ctx, args) => {
    const fact = await ctx.db.get(args.factId);
    if (!fact) throw new Error("Fact not found.");
    const { membership } = await requireBotAccess(ctx, fact.botId, "editor");
    if (fact.status === "confirmed") return;
    const beforeStatus = fact.status;
    await ctx.db.patch(fact._id, {
      status: "confirmed",
      confirmedBy: membership.userId,
      confirmedAt: Date.now(),
    });
    await markReviewed(ctx, fact.botId);
    if (!fact.embedding || fact.embedding.length === 0) await scheduleEmbedding(ctx, fact._id);
    await logActivity(ctx, {
      workspaceId: fact.workspaceId,
      botId: fact.botId,
      actor: "owner",
      actorUserId: membership.userId,
      action: "fact.confirmed",
      targetType: "fact",
      targetId: fact._id,
      summary: `Confirmed fact: ${fact.statement}`,
      before: { status: beforeStatus },
      after: { status: "confirmed" },
    });
  },
});

export const reject = mutation({
  args: { factId: v.id("facts") },
  handler: async (ctx, args) => {
    const fact = await ctx.db.get(args.factId);
    if (!fact) throw new Error("Fact not found.");
    const { membership } = await requireBotAccess(ctx, fact.botId, "editor");
    if (fact.status === "rejected") return;
    const beforeStatus = fact.status;
    await ctx.db.patch(fact._id, { status: "rejected" });
    await logActivity(ctx, {
      workspaceId: fact.workspaceId,
      botId: fact.botId,
      actor: "owner",
      actorUserId: membership.userId,
      action: "fact.rejected",
      targetType: "fact",
      targetId: fact._id,
      summary: `Rejected fact: ${fact.statement}`,
      before: { status: beforeStatus },
      after: { status: "rejected" },
    });
  },
});

export const edit = mutation({
  args: {
    factId: v.id("facts"),
    statement: v.string(),
    category: v.optional(factCategoryValidator),
  },
  handler: async (ctx, args) => {
    const fact = await ctx.db.get(args.factId);
    if (!fact) throw new Error("Fact not found.");
    const { membership } = await requireBotAccess(ctx, fact.botId, "editor");
    const statement = args.statement.trim();
    if (!statement) throw new Error("Write what the fact should say.");
    if (statement.length > 500) throw new Error("Keep the fact under 500 characters.");
    const newId = await ctx.db.insert("facts", {
      botId: fact.botId,
      workspaceId: fact.workspaceId,
      sourceId: fact.sourceId,
      category: args.category ?? fact.category,
      statement,
      origin: fact.origin,
      status: "confirmed",
      confidence: fact.confidence,
      evidence: fact.evidence,
      embedding: fact.embedding,
      confirmedBy: membership.userId,
      confirmedAt: Date.now(),
      supersedes: fact._id,
    });
    await ctx.db.patch(fact._id, { status: "rejected" });
    await markReviewed(ctx, fact.botId);
    await logActivity(ctx, {
      workspaceId: fact.workspaceId,
      botId: fact.botId,
      actor: "owner",
      actorUserId: membership.userId,
      action: "fact.edited",
      targetType: "fact",
      targetId: newId,
      summary: `Edited fact: ${statement}`,
      before: { statement: fact.statement, category: fact.category },
      after: { statement, category: args.category ?? fact.category, supersedes: fact._id },
    });
    return newId;
  },
});

export const createManual = mutation({
  args: {
    botId: v.id("bots"),
    statement: v.string(),
    category: factCategoryValidator,
  },
  handler: async (ctx, args) => {
    const { bot, membership } = await requireBotAccess(ctx, args.botId, "editor");
    const statement = args.statement.trim();
    if (!statement) throw new Error("Write what the fact should say.");
    if (statement.length > 500) throw new Error("Keep the fact under 500 characters.");
    const factId = await ctx.db.insert("facts", {
      botId: bot._id,
      workspaceId: bot.workspaceId,
      category: args.category,
      statement,
      origin: "manual",
      status: "confirmed",
      confidence: 1,
      confirmedBy: membership.userId,
      confirmedAt: Date.now(),
    });
    await scheduleEmbedding(ctx, factId);
    await logActivity(ctx, {
      workspaceId: bot.workspaceId,
      botId: bot._id,
      actor: "owner",
      actorUserId: membership.userId,
      action: "fact.created",
      targetType: "fact",
      targetId: factId,
      summary: `Added fact: ${statement}`,
    });
    return factId;
  },
});

export const restore = mutation({
  args: {
    factId: v.id("facts"),
    status: v.union(
      v.literal("pending"),
      v.literal("confirmed"),
      v.literal("rejected"),
      v.literal("conflict"),
      v.literal("stale"),
    ),
  },
  handler: async (ctx, args) => {
    const fact = await ctx.db.get(args.factId);
    if (!fact) throw new Error("Fact not found.");
    const { membership } = await requireBotAccess(ctx, fact.botId, "editor");
    await ctx.db.patch(fact._id, { status: args.status });
    await logActivity(ctx, {
      workspaceId: fact.workspaceId,
      botId: fact.botId,
      actor: "owner",
      actorUserId: membership.userId,
      action: "fact.restored",
      targetType: "fact",
      targetId: fact._id,
      summary: `Restored fact to ${args.status}: ${fact.statement}`,
      before: { status: fact.status },
      after: { status: args.status },
    });
  },
});

export const textSearch = internalQuery({
  args: { botId: v.id("bots"), query: v.string() },
  handler: async (ctx, args) => {
    const results = await ctx.db
      .query("facts")
      .withSearchIndex("search_statement", (q) =>
        q.search("statement", args.query).eq("botId", args.botId).eq("status", "confirmed"),
      )
      .take(12);
    return results.map((f) => ({ factId: f._id }));
  },
});

export const getManyByIds = internalQuery({
  args: { factIds: v.array(v.id("facts")) },
  handler: async (ctx, args) => {
    const out = [];
    for (const id of args.factIds) {
      const fact = await ctx.db.get(id);
      if (fact) {
        out.push({
          factId: fact._id,
          statement: fact.statement,
          category: fact.category,
          status: fact.status,
          evidence: fact.evidence,
        });
      }
    }
    return out;
  },
});

export const dedupeCandidates = internalQuery({
  args: { botId: v.id("bots") },
  handler: async (ctx, args) => {
    const pending = await ctx.db
      .query("facts")
      .withIndex("by_bot_status", (q) => q.eq("botId", args.botId).eq("status", "pending"))
      .collect();
    const confirmed = await ctx.db
      .query("facts")
      .withIndex("by_bot_status", (q) => q.eq("botId", args.botId).eq("status", "confirmed"))
      .collect();
    return [...pending, ...confirmed].map((f) => ({
      _id: f._id,
      sourceId: f.sourceId,
      statement: f.statement,
      category: f.category,
      status: f.status,
      embedding: f.embedding,
    }));
  },
});

export const byIds = internalQuery({
  args: { factIds: v.array(v.id("facts")) },
  handler: async (ctx, args) => {
    const out = [];
    for (const id of args.factIds) {
      const fact = await ctx.db.get(id);
      if (fact && fact.status === "confirmed") {
        out.push({ _id: fact._id, statement: fact.statement, category: fact.category, evidence: fact.evidence });
      }
    }
    return out;
  },
});

export const insertPending = internalMutation({
  args: {
    botId: v.id("bots"),
    workspaceId: v.id("workspaces"),
    sourceId: v.optional(v.id("sources")),
    category: factCategoryValidator,
    statement: v.string(),
    origin: v.union(
      v.literal("crawl"),
      v.literal("document"),
      v.literal("image"),
      v.literal("interview"),
      v.literal("learned"),
      v.literal("manual"),
    ),
    confidence: v.optional(v.number()),
    evidence: v.optional(v.string()),
    embedding: v.optional(v.array(v.float64())),
    status: v.optional(v.union(v.literal("pending"), v.literal("conflict"))),
  },
  handler: async (ctx, args) => {
    return await ctx.db.insert("facts", {
      botId: args.botId,
      workspaceId: args.workspaceId,
      sourceId: args.sourceId,
      category: args.category,
      statement: args.statement,
      origin: args.origin,
      status: args.status ?? "pending",
      confidence: args.confidence,
      evidence: args.evidence,
      embedding: args.embedding,
    });
  },
});

export const getForEmbedding = internalQuery({
  args: { factId: v.id("facts") },
  handler: async (ctx, args) => {
    const fact = await ctx.db.get(args.factId);
    if (!fact) return null;
    return {
      _id: fact._id,
      statement: fact.statement,
      hasEmbedding: Boolean(fact.embedding && fact.embedding.length > 0),
    };
  },
});

export const setEmbedding = internalMutation({
  args: { factId: v.id("facts"), embedding: v.array(v.float64()) },
  handler: async (ctx, args) => {
    const fact = await ctx.db.get(args.factId);
    if (!fact) return;
    if (fact.embedding && fact.embedding.length > 0) return;
    await ctx.db.patch(fact._id, { embedding: args.embedding });
  },
});

async function scheduleEmbedding(ctx: MutationCtx, factId: Id<"facts">) {
  if (process.env.VITEST === "true") return;
  try {
    await ctx.scheduler.runAfter(0, internal.factEmbed.embedFact, { factId });
  } catch {
    // Embedding is filled in when the provider is reachable; retrieval still uses text search until then.
  }
}

export const applyRecrawlDiff = internalMutation({
  args: {
    sourceId: v.id("sources"),
    staleIds: v.array(v.id("facts")),
    removeIds: v.array(v.id("facts")),
  },
  handler: async (ctx, args) => {
    const source = await ctx.db.get(args.sourceId);
    if (!source) return;
    const staleTouched: string[] = [];
    for (const id of args.removeIds) {
      const fact = await ctx.db.get(id);
      if (fact && (fact.status === "pending" || fact.status === "conflict")) await ctx.db.delete(id);
    }
    for (const id of args.staleIds) {
      const fact = await ctx.db.get(id);
      if (!fact) continue;
      if (fact.status === "confirmed") {
        await ctx.db.patch(id, { status: "stale" });
        staleTouched.push(fact.statement);
      } else if (fact.status === "pending" || fact.status === "conflict") {
        await ctx.db.delete(id);
      }
    }
    if (staleTouched.length > 0) {
      await logActivity(ctx, {
        workspaceId: source.workspaceId,
        botId: source.botId,
        actor: "parley",
        action: "fact.stale",
        targetType: "source",
        targetId: source._id,
        summary: `Marked ${staleTouched.length} facts stale after re-crawling ${source.title}`,
      });
      const members = await ctx.db
        .query("memberships")
        .withIndex("by_workspace", (q) => q.eq("workspaceId", source.workspaceId))
        .collect();
      for (const member of members) {
        if (member.role !== "owner" && member.role !== "admin") continue;
        await ctx.db.insert("notifications", {
          userId: member.userId,
          workspaceId: source.workspaceId,
          type: "stale",
          title: "Some facts are out of date",
          body: `${staleTouched.length} facts from ${source.title} are no longer on the page.`,
          href: `/app/bots/${source.botId}/knowledge`,
        });
      }
    }
    return { stale: staleTouched.length };
  },
});

/** Daily freshness job: facts from URL sources that have not synced for twice their recrawl window become stale. */
export const markStale = internalMutation({
  args: {},
  handler: async (ctx): Promise<{ stale: number }> => {
    const now = Date.now();
    const day = 24 * 60 * 60 * 1000;
    const bots = await ctx.db.query("bots").take(200);
    const sources = [];
    for (const bot of bots) {
      const rows = await ctx.db
        .query("sources")
        .withIndex("by_bot_group", (q) => q.eq("botId", bot._id).eq("group", "website"))
        .take(50);
      sources.push(...rows);
    }
    let count = 0;
    for (const source of sources) {
      if (source.kind !== "url" || !source.lastSyncedAt) continue;
      const windowDays = source.recrawlEveryDays ?? 7;
      if (now - source.lastSyncedAt <= windowDays * 2 * day) continue;
      const facts = await ctx.db
        .query("facts")
        .withIndex("by_source", (q) => q.eq("sourceId", source._id))
        .collect();
      let marked = 0;
      for (const fact of facts) {
        if (fact.status !== "confirmed") continue;
        await ctx.db.patch(fact._id, { status: "stale" });
        marked += 1;
        count += 1;
      }
      if (marked > 0) {
        await ctx.db.insert("activity", {
          workspaceId: source.workspaceId,
          botId: source.botId,
          actor: "parley",
          action: "fact.stale",
          targetType: "source",
          targetId: source._id,
          summary: `Marked ${marked} facts stale from ${source.title}`,
        });
        const members = await ctx.db
          .query("memberships")
          .withIndex("by_workspace", (q) => q.eq("workspaceId", source.workspaceId))
          .collect();
        for (const member of members) {
          if (member.role !== "owner" && member.role !== "admin") continue;
          await ctx.db.insert("notifications", {
            userId: member.userId,
            workspaceId: source.workspaceId,
            type: "stale",
            title: "Some facts are out of date",
            body: `${marked} facts from ${source.title} need a refresh.`,
            href: `/app/bots/${source.botId}/knowledge`,
          });
        }
      }
    }
    return { stale: count };
  },
});
