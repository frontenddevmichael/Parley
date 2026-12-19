import { v } from "convex/values";
import { internalMutation, mutation, query } from "./_generated/server";
import { requireMember, requireUser } from "./lib/authz";

export const list = query({
  args: { workspaceId: v.id("workspaces") },
  handler: async (ctx, args) => {
    const { userId } = await requireMember(ctx, args.workspaceId, "viewer");
    const rows = await ctx.db
      .query("notifications")
      .withIndex("by_user_read", (q) => q.eq("userId", userId))
      .order("desc")
      .take(50);
    return rows
      .filter((row) => row.workspaceId === args.workspaceId)
      .map((row) => ({
        _id: row._id,
        type: row.type,
        title: row.title,
        body: row.body,
        href: row.href,
        readAt: row.readAt,
        _creationTime: row._creationTime,
      }));
  },
});

export const unreadCount = query({
  args: { workspaceId: v.id("workspaces") },
  handler: async (ctx, args) => {
    const { userId } = await requireMember(ctx, args.workspaceId, "viewer");
    const rows = await ctx.db
      .query("notifications")
      .withIndex("by_user_read", (q) => q.eq("userId", userId).eq("readAt", undefined))
      .collect();
    return rows.filter((row) => row.workspaceId === args.workspaceId).length;
  },
});

export const markRead = mutation({
  args: { notificationId: v.id("notifications") },
  handler: async (ctx, args) => {
    const userId = await requireUser(ctx);
    const row = await ctx.db.get(args.notificationId);
    if (!row) throw new Error("Notification not found.");
    if (row.userId !== userId) throw new Error("Notification not found.");
    if (!row.readAt) await ctx.db.patch(row._id, { readAt: Date.now() });
  },
});

export const markAllRead = mutation({
  args: { workspaceId: v.id("workspaces") },
  handler: async (ctx, args) => {
    const { userId } = await requireMember(ctx, args.workspaceId, "viewer");
    const rows = await ctx.db
      .query("notifications")
      .withIndex("by_user_read", (q) => q.eq("userId", userId).eq("readAt", undefined))
      .collect();
    for (const row of rows) {
      if (row.workspaceId === args.workspaceId) await ctx.db.patch(row._id, { readAt: Date.now() });
    }
  },
});

export const create = internalMutation({
  args: {
    userId: v.id("users"),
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
    await ctx.db.insert("notifications", { ...args });
  },
});
