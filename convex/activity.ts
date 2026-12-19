import { v } from "convex/values";
import { internalMutation, mutation, query } from "./_generated/server";
import { requireMember } from "./lib/authz";

export const log = internalMutation({
  args: {
    workspaceId: v.id("workspaces"),
    botId: v.optional(v.id("bots")),
    actor: v.union(v.literal("owner"), v.literal("parley"), v.literal("system")),
    actorUserId: v.optional(v.id("users")),
    action: v.string(),
    targetType: v.string(),
    targetId: v.string(),
    summary: v.string(),
    before: v.optional(v.any()),
    after: v.optional(v.any()),
  },
  handler: async (ctx, args) => {
    await ctx.db.insert("activity", args);
  },
});

export const list = query({
  args: {
    workspaceId: v.id("workspaces"),
    botId: v.optional(v.id("bots")),
    actor: v.optional(v.union(v.literal("owner"), v.literal("parley"), v.literal("system"))),
    action: v.optional(v.string()),
    limit: v.optional(v.number()),
  },
  handler: async (ctx, args) => {
    await requireMember(ctx, args.workspaceId, "viewer");
    const limit = Math.min(Math.max(args.limit ?? 50, 1), 200);
    const base = args.botId
      ? ctx.db.query("activity").withIndex("by_bot", (q) => q.eq("botId", args.botId))
      : ctx.db.query("activity").withIndex("by_workspace", (q) => q.eq("workspaceId", args.workspaceId));
    const rows = await base.order("desc").take(limit * 3);
    return rows
      .filter((row) => {
        if (row.workspaceId !== args.workspaceId) return false;
        if (args.botId && row.botId !== args.botId) return false;
        if (args.actor && row.actor !== args.actor) return false;
        if (args.action && row.action !== args.action) return false;
        return true;
      })
      .slice(0, limit)
      .map((row) => ({
        _id: row._id,
        botId: row.botId,
        actor: row.actor,
        action: row.action,
        targetType: row.targetType,
        targetId: row.targetId,
        summary: row.summary,
        hasRollback: row.targetType === "fact" && row.action === "fact.edited",
        _creationTime: row._creationTime,
      }));
  },
});

export const rollback = mutation({
  args: { activityId: v.id("activity") },
  handler: async (ctx, args) => {
    const entry = await ctx.db.get(args.activityId);
    if (!entry) throw new Error("Activity entry not found.");
    const { userId } = await requireMember(ctx, entry.workspaceId, "editor");
    if (entry.targetType !== "fact" || entry.action !== "fact.edited") {
      throw new Error("Only fact edits can be rolled back.");
    }
    const before = entry.before as { statement?: string; category?: string } | undefined;
    const after = entry.after as { statement?: string; category?: string; supersedes?: string } | undefined;
    const currentId = ctx.db.normalizeId("facts", entry.targetId);
    if (!currentId) throw new Error("The fact from this entry no longer exists.");
    const current = await ctx.db.get(currentId);
    if (!current) throw new Error("The fact from this entry no longer exists.");

    if (after?.supersedes) {
      const previousId = ctx.db.normalizeId("facts", after.supersedes);
      if (!previousId) throw new Error("The earlier fact no longer exists.");
      const previous = await ctx.db.get(previousId);
      if (!previous) throw new Error("The earlier fact no longer exists.");
      const category = before?.category;
      const validCategory =
        category === "pricing" ||
        category === "products" ||
        category === "delivery" ||
        category === "payments" ||
        category === "returns" ||
        category === "hours" ||
        category === "location" ||
        category === "contact" ||
        category === "policies" ||
        category === "other"
          ? category
          : undefined;
      await ctx.db.patch(previous._id, {
        status: "confirmed",
        ...(before?.statement ? { statement: before.statement } : {}),
        ...(validCategory ? { category: validCategory } : {}),
      });
      if (current.status !== "rejected") {
        await ctx.db.patch(current._id, { status: "rejected" });
      }
      await ctx.db.insert("activity", {
        workspaceId: entry.workspaceId,
        botId: entry.botId,
        actor: "owner",
        actorUserId: userId,
        action: "fact.rollback",
        targetType: "fact",
        targetId: previous._id,
        summary: `Rolled back edit: restored "${before?.statement ?? ""}"`,
      });
      return;
    }
    if (before?.statement) {
      await ctx.db.patch(current._id, { statement: before.statement });
      await ctx.db.insert("activity", {
        workspaceId: entry.workspaceId,
        botId: entry.botId,
        actor: "owner",
        actorUserId: userId,
        action: "fact.rollback",
        targetType: "fact",
        targetId: current._id,
        summary: `Rolled back edit: restored "${before.statement}"`,
      });
    }
  },
});
