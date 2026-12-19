import { v } from "convex/values";
import { internalMutation, internalQuery, query } from "./_generated/server";

import { requireMember } from "./lib/authz";
import { periodKey } from "./lib/format";

export const forWorkspace = query({
  args: { workspaceId: v.id("workspaces") },
  handler: async (ctx, args) => {
    const { workspace } = await requireMember(ctx, args.workspaceId, "viewer");
    const period = periodKey(Date.now(), workspace.timezone);
    const usage = await ctx.db
      .query("usage")
      .withIndex("by_workspace_period", (q) => q.eq("workspaceId", args.workspaceId).eq("period", period))
      .unique();
    const plan = await ctx.db
      .query("plans")
      .withIndex("by_key", (q) => q.eq("key", workspace.plan))
      .unique();
    return {
      period,
      conversations: usage?.conversations ?? 0,
      pagesCrawled: usage?.pagesCrawled ?? 0,
      tokensIn: usage?.tokensIn ?? 0,
      tokensOut: usage?.tokensOut ?? 0,
      planKey: workspace.plan,
      planName: plan?.name ?? workspace.plan,
      limits: plan?.limits ?? null,
    };
  },
});

export const check = internalQuery({
  args: {
    workspaceId: v.id("workspaces"),
    metric: v.union(v.literal("conversations"), v.literal("pagesCrawled")),
  },
  handler: async (ctx, args) => {
    const workspace = await ctx.db.get(args.workspaceId);
    if (!workspace) return { allowed: false, used: 0, limit: 0 };
    const plan = await ctx.db
      .query("plans")
      .withIndex("by_key", (q) => q.eq("key", workspace.plan))
      .unique();
    const period = periodKey(Date.now(), workspace.timezone);
    const usage = await ctx.db
      .query("usage")
      .withIndex("by_workspace_period", (q) => q.eq("workspaceId", args.workspaceId).eq("period", period))
      .unique();
    const limit =
      args.metric === "conversations" ? (plan?.limits.conversations ?? 50) : (plan?.limits.pages ?? 25);
    const used = args.metric === "conversations" ? (usage?.conversations ?? 0) : (usage?.pagesCrawled ?? 0);
    return { allowed: used < limit, used, limit };
  },
});

export const increment = internalMutation({
  args: {
    workspaceId: v.id("workspaces"),
    conversations: v.optional(v.number()),
    pagesCrawled: v.optional(v.number()),
    tokensIn: v.optional(v.number()),
    tokensOut: v.optional(v.number()),
  },
  handler: async (ctx, args) => {
    const workspace = await ctx.db.get(args.workspaceId);
    if (!workspace) throw new Error("Workspace not found.");
    const period = periodKey(Date.now(), workspace.timezone);
    const usage = await ctx.db
      .query("usage")
      .withIndex("by_workspace_period", (q) => q.eq("workspaceId", args.workspaceId).eq("period", period))
      .unique();
    if (usage) {
      await ctx.db.patch(usage._id, {
        conversations: usage.conversations + (args.conversations ?? 0),
        pagesCrawled: usage.pagesCrawled + (args.pagesCrawled ?? 0),
        tokensIn: usage.tokensIn + (args.tokensIn ?? 0),
        tokensOut: usage.tokensOut + (args.tokensOut ?? 0),
      });
    } else {
      await ctx.db.insert("usage", {
        workspaceId: args.workspaceId,
        period,
        conversations: args.conversations ?? 0,
        pagesCrawled: args.pagesCrawled ?? 0,
        tokensIn: args.tokensIn ?? 0,
        tokensOut: args.tokensOut ?? 0,
      });
    }
  },
});
