import { v } from "convex/values";
import { internalMutation, mutation, query } from "./_generated/server";
import { requireBotAccess } from "./lib/authz";
import { factCategoryValidator } from "./lib/validators";

export const listOpen = query({
  args: { botId: v.id("bots") },
  handler: async (ctx, args) => {
    await requireBotAccess(ctx, args.botId, "viewer");
    const conflicts = await ctx.db
      .query("conflicts")
      .withIndex("by_bot_status", (q) => q.eq("botId", args.botId).eq("status", "open"))
      .collect();
    const out = [];
    for (const conflict of conflicts) {
      const factA = await ctx.db.get(conflict.factAId);
      const factB = await ctx.db.get(conflict.factBId);
      if (!factA || !factB) continue;
      out.push({
        _id: conflict._id,
        factA: { _id: factA._id, statement: factA.statement, category: factA.category, evidence: factA.evidence },
        factB: { _id: factB._id, statement: factB.statement, category: factB.category, evidence: factB.evidence },
      });
    }
    return out;
  },
});

export const createDetect = internalMutation({
  args: {
    botId: v.id("bots"),
    factAId: v.id("facts"),
    factBId: v.id("facts"),
  },
  handler: async (ctx, args) => {
    const existing = await ctx.db
      .query("conflicts")
      .withIndex("by_bot_status", (q) => q.eq("botId", args.botId).eq("status", "open"))
      .collect();
    const duplicate = existing.some(
      (c) =>
        (c.factAId === args.factAId && c.factBId === args.factBId) ||
        (c.factAId === args.factBId && c.factBId === args.factAId),
    );
    if (duplicate) return null;
    await ctx.db.patch(args.factAId, { status: "conflict" });
    await ctx.db.patch(args.factBId, { status: "conflict" });
    const conflictId = await ctx.db.insert("conflicts", {
      botId: args.botId,
      factAId: args.factAId,
      factBId: args.factBId,
      status: "open",
    });
    return conflictId;
  },
});

export const resolve = mutation({
  args: {
    conflictId: v.id("conflicts"),
    choice: v.union(v.literal("a"), v.literal("b"), v.literal("neither")),
    statement: v.optional(v.string()),
    category: v.optional(factCategoryValidator),
  },
  handler: async (ctx, args) => {
    const conflict = await ctx.db.get(args.conflictId);
    if (!conflict) throw new Error("Conflict not found.");
    const { bot, membership } = await requireBotAccess(ctx, conflict.botId, "editor");
    if (conflict.status === "resolved") return;
    const factA = await ctx.db.get(conflict.factAId);
    const factB = await ctx.db.get(conflict.factBId);
    if (!factA || !factB) throw new Error("One of the facts no longer exists.");

    let resolvedFactId = factA._id;
    if (args.choice === "a") {
      await ctx.db.patch(factA._id, { status: "confirmed", confirmedBy: membership.userId, confirmedAt: Date.now() });
      await ctx.db.patch(factB._id, { status: "rejected" });
      resolvedFactId = factA._id;
    } else if (args.choice === "b") {
      await ctx.db.patch(factB._id, { status: "confirmed", confirmedBy: membership.userId, confirmedAt: Date.now() });
      await ctx.db.patch(factA._id, { status: "rejected" });
      resolvedFactId = factB._id;
    } else {
      await ctx.db.patch(factA._id, { status: "rejected" });
      await ctx.db.patch(factB._id, { status: "rejected" });
      resolvedFactId = factA._id;
    }

    const statement = args.statement?.trim();
    if (args.choice === "a" || args.choice === "b") {
      if (statement) {
        const editedId = await ctx.db.insert("facts", {
          botId: factA.botId,
          workspaceId: factA.workspaceId,
          sourceId: factA.sourceId,
          category: args.category ?? factA.category,
          statement,
          origin: factA.origin,
          status: "confirmed",
          confidence: 1,
          evidence: factA.evidence,
          confirmedBy: membership.userId,
          confirmedAt: Date.now(),
          supersedes: resolvedFactId,
        });
        const winner = args.choice === "a" ? factA : factB;
        await ctx.db.patch(winner._id, { status: "rejected" });
        resolvedFactId = editedId;
      } else if (args.category) {
        await ctx.db.patch(resolvedFactId, { category: args.category });
      }
    }

    await ctx.db.patch(conflict._id, { status: "resolved", resolvedFactId });
    await ctx.db.insert("activity", {
      workspaceId: bot.workspaceId,
      botId: bot._id,
      actor: "owner",
      actorUserId: membership.userId,
      action: "conflict.resolved",
      targetType: "conflict",
      targetId: conflict._id,
      summary:
        args.choice === "a"
          ? `Resolved conflict: kept "${factA.statement}"`
          : args.choice === "b"
            ? `Resolved conflict: kept "${factB.statement}"`
            : `Resolved conflict: removed both facts`,
      before: { factA: factA.status, factB: factB.status },
      after: { resolvedFactId },
    });
    return resolvedFactId;
  },
});
