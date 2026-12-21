import { v } from "convex/values";
import { mutation, query } from "./_generated/server";
import { requireMember, requireUser } from "./lib/authz";
import { periodKey } from "./lib/format";

async function primaryWorkspace(ctx: Parameters<typeof requireUser>[0], userId: Awaited<ReturnType<typeof requireUser>>) {
  const profile = await ctx.db
    .query("userProfiles")
    .withIndex("by_user", (q) => q.eq("userId", userId))
    .unique();
  if (profile?.defaultWorkspaceId) {
    const workspace = await ctx.db.get(profile.defaultWorkspaceId);
    if (workspace) return workspace;
  }
  const membership = await ctx.db
    .query("memberships")
    .withIndex("by_user", (q) => q.eq("userId", userId))
    .first();
  if (!membership) return null;
  return await ctx.db.get(membership.workspaceId);
}

export const current = query({
  args: {},
  handler: async (ctx) => {
    const userId = await requireUser(ctx);
    const workspace = await primaryWorkspace(ctx, userId);
    if (!workspace) return null;
    const membership = await ctx.db
      .query("memberships")
      .withIndex("by_workspace_user", (q) => q.eq("workspaceId", workspace._id).eq("userId", userId))
      .unique();
    const role = membership?.role ?? "viewer";
    const plan = await ctx.db
      .query("plans")
      .withIndex("by_key", (q) => q.eq("key", workspace.plan))
      .unique();
    return { workspace, role, plan: plan ? { key: plan.key, name: plan.name, limits: plan.limits } : null };
  },
});

export const listMine = query({
  args: {},
  handler: async (ctx) => {
    const userId = await requireUser(ctx);
    const memberships = await ctx.db
      .query("memberships")
      .withIndex("by_user", (q) => q.eq("userId", userId))
      .collect();
    const workspaces = [];
    for (const membership of memberships) {
      const workspace = await ctx.db.get(membership.workspaceId);
      if (!workspace) continue;
      workspaces.push({
        _id: workspace._id,
        name: workspace.name,
        kind: workspace.kind,
        plan: workspace.plan,
        role: membership.role,
      });
    }
    // Client workspaces an agency member can access.
    for (const membership of memberships) {
      if (membership.role !== "owner" && membership.role !== "admin") continue;
      const clients = await ctx.db
        .query("workspaces")
        .withIndex("by_agency", (q) => q.eq("agencyId", membership.workspaceId))
        .collect();
      for (const client of clients) {
        if (workspaces.some((w) => w._id === client._id)) continue;
        workspaces.push({
          _id: client._id,
          name: client.name,
          kind: client.kind,
          plan: client.plan,
          role: membership.role,
        });
      }
    }
    return workspaces;
  },
});

export const create = mutation({
  args: {
    name: v.string(),
    kind: v.optional(v.union(v.literal("business"), v.literal("agency"))),
  },
  handler: async (ctx, args) => {
    const userId = await requireUser(ctx);
    const name = args.name.trim();
    if (!name) throw new Error("Give the workspace a name.");
    if (name.length > 80) throw new Error("Use 80 characters or fewer.");

    const workspaceId = await ctx.db.insert("workspaces", {
      name,
      kind: args.kind ?? "business",
      plan: "free",
      timezone: "Africa/Lagos",
      setup: { sourcesAdded: false, reviewed: false, tested: false, installed: false },
    });
    await ctx.db.insert("memberships", { workspaceId, userId, role: "owner" });
    await ctx.db.insert("subscriptions", { workspaceId, planKey: "free", status: "free" });
    await ctx.db.insert("usage", {
      workspaceId,
      period: periodKey(Date.now(), "Africa/Lagos"),
      conversations: 0,
      pagesCrawled: 0,
      tokensIn: 0,
      tokensOut: 0,
    });

    const profile = await ctx.db
      .query("userProfiles")
      .withIndex("by_user", (q) => q.eq("userId", userId))
      .unique();
    if (profile) {
      await ctx.db.patch(profile._id, { defaultWorkspaceId: profile.defaultWorkspaceId ?? workspaceId });
    } else {
      await ctx.db.insert("userProfiles", {
        userId,
        defaultWorkspaceId: workspaceId,
        theme: "system",
        notify: { email: true, whatsapp: false, inApp: true },
      });
    }
    return workspaceId;
  },
});

export const update = mutation({
  args: {
    workspaceId: v.id("workspaces"),
    name: v.optional(v.string()),
    timezone: v.optional(v.string()),
    avgOrderValueKobo: v.optional(v.number()),
  },
  handler: async (ctx, args) => {
    await requireMember(ctx, args.workspaceId, "admin");
    const patch: { name?: string; timezone?: string; avgOrderValueKobo?: number } = {};
    if (args.name !== undefined) {
      const name = args.name.trim();
      if (!name) throw new Error("Give the workspace a name.");
      if (name.length > 80) throw new Error("Use 80 characters or fewer.");
      patch.name = name;
    }
    if (args.timezone !== undefined) patch.timezone = args.timezone;
    if (args.avgOrderValueKobo !== undefined) {
      if (!Number.isInteger(args.avgOrderValueKobo) || args.avgOrderValueKobo < 0) {
        throw new Error("Average order value must be a whole number of kobo.");
      }
      patch.avgOrderValueKobo = args.avgOrderValueKobo;
    }
    await ctx.db.patch(args.workspaceId, patch);
  },
});

export const exportData = query({
  args: { workspaceId: v.id("workspaces") },
  handler: async (ctx, args) => {
    const { workspace } = await requireMember(ctx, args.workspaceId, "admin");
    const bots = await ctx.db
      .query("bots")
      .withIndex("by_workspace", (q) => q.eq("workspaceId", args.workspaceId))
      .collect();
    const botRows = [];
    for (const bot of bots) {
      const facts = await ctx.db
        .query("facts")
        .withIndex("by_bot_status", (q) => q.eq("botId", bot._id))
        .collect();
      botRows.push({
        name: bot.name,
        status: bot.status,
        templateKey: bot.templateKey ?? null,
        personality: bot.personality,
        proactivity: bot.proactivity,
        rules: bot.rules,
        facts: facts.map((fact) => ({
          category: fact.category,
          statement: fact.statement,
          status: fact.status,
          origin: fact.origin,
        })),
      });
    }
    const memberships = await ctx.db
      .query("memberships")
      .withIndex("by_workspace", (q) => q.eq("workspaceId", args.workspaceId))
      .collect();
    const members = [];
    for (const membership of memberships) {
      const user = await ctx.db.get(membership.userId);
      members.push({ email: user?.email ?? null, name: user?.name ?? null, role: membership.role });
    }
    const conversations = await ctx.db
      .query("conversations")
      .withIndex("by_workspace_lastMessage", (q) => q.eq("workspaceId", args.workspaceId))
      .collect();
    const leads = await ctx.db
      .query("leads")
      .withIndex("by_workspace", (q) => q.eq("workspaceId", args.workspaceId))
      .collect();
    return {
      exportedAt: new Date().toISOString(),
      workspace: {
        name: workspace.name,
        kind: workspace.kind,
        plan: workspace.plan,
        timezone: workspace.timezone,
        avgOrderValueKobo: workspace.avgOrderValueKobo ?? null,
        branding: workspace.branding
          ? {
              name: workspace.branding.name,
              accent: workspace.branding.accent ?? null,
              customDomain: workspace.branding.customDomain ?? null,
            }
          : null,
      },
      bots: botRows,
      members,
      counts: { conversations: conversations.length, leads: leads.length },
    };
  },
});

export const requestDeletion = mutation({
  args: { workspaceId: v.id("workspaces"), confirmName: v.string() },
  handler: async (ctx, args) => {
    const { userId, workspace } = await requireMember(ctx, args.workspaceId, "owner");
    if (args.confirmName.trim().toLowerCase() !== workspace.name.trim().toLowerCase()) {
      throw new Error("Type the workspace name to confirm.");
    }
    await ctx.db.insert("systemEvents", {
      level: "warn",
      scope: "workspace.deletion_requested",
      workspaceId: args.workspaceId,
      message: `Owner requested deletion of workspace ${workspace.name}`,
      data: { requestedBy: userId },
    });
    await ctx.db.insert("activity", {
      workspaceId: args.workspaceId,
      actor: "owner",
      actorUserId: userId,
      action: "workspace.deletion_requested",
      targetType: "workspace",
      targetId: args.workspaceId,
      summary: `Requested deletion of workspace ${workspace.name}`,
    });
    return { requested: true };
  },
});

export const setDefault = mutation({
  args: { workspaceId: v.id("workspaces") },
  handler: async (ctx, args) => {
    const { userId } = await requireMember(ctx, args.workspaceId, "viewer");
    const profile = await ctx.db
      .query("userProfiles")
      .withIndex("by_user", (q) => q.eq("userId", userId))
      .unique();
    if (profile) await ctx.db.patch(profile._id, { defaultWorkspaceId: args.workspaceId });
    else await ctx.db.insert("userProfiles", { userId, defaultWorkspaceId: args.workspaceId });
  },
});
