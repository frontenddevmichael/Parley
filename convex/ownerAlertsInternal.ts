import { v } from "convex/values";
import { internalMutation, internalQuery } from "./_generated/server";
export type AlertRecipient = {
  userId: string;
  email: string | null;
  phone: string | null;
  notify: { email: boolean; whatsapp: boolean; inApp: boolean };
};

export const alertContext = internalQuery({
  args: { workspaceId: v.id("workspaces") },
  handler: async (ctx, args) => {
    const workspace = await ctx.db.get(args.workspaceId);
    if (!workspace) throw new Error("Workspace not found.");
    const members = await ctx.db
      .query("memberships")
      .withIndex("by_workspace", (q) => q.eq("workspaceId", args.workspaceId))
      .collect();
    const recipients: AlertRecipient[] = [];
    for (const member of members) {
      if (member.role !== "owner" && member.role !== "admin") continue;
      const user = await ctx.db.get(member.userId);
      const profile = await ctx.db
        .query("userProfiles")
        .withIndex("by_user", (q) => q.eq("userId", member.userId))
        .unique();
      const notify = profile?.notify ?? { email: true, whatsapp: false, inApp: true };
      recipients.push({
        userId: member.userId,
        email: user?.email ?? null,
        phone: profile?.whatsappNumber ?? null,
        notify: {
          email: notify.email !== false,
          whatsapp: notify.whatsapp === true,
          inApp: notify.inApp !== false,
        },
      });
    }

    let channel: { phoneNumberId: string; secret: { ciphertext: string; iv: string } } | null = null;
    const bots = await ctx.db
      .query("bots")
      .withIndex("by_workspace", (q) => q.eq("workspaceId", args.workspaceId))
      .collect();
    for (const bot of bots) {
      if (channel) break;
      const channels = await ctx.db
        .query("channels")
        .withIndex("by_bot", (q) => q.eq("botId", bot._id))
        .collect();
      const connected = channels.find((row) => row.kind === "whatsapp" && row.status === "connected");
      if (!connected) continue;
      const secret = await ctx.db
        .query("channelSecrets")
        .withIndex("by_owner", (q) =>
          q.eq("workspaceId", args.workspaceId).eq("ownerRef", connected._id),
        )
        .first();
      if (!secret) continue;
      channel = {
        phoneNumberId: connected.externalAccountId,
        secret: { ciphertext: secret.ciphertext, iv: secret.iv },
      };
    }

    return { workspaceName: workspace.name, recipients, channel };
  },
});

export const createInApp = internalMutation({
  args: {
    userId: v.id("users"),
    workspaceId: v.id("workspaces"),
    title: v.string(),
    body: v.string(),
    href: v.string(),
  },
  handler: async (ctx, args) => {
    await ctx.db.insert("notifications", {
      userId: args.userId,
      workspaceId: args.workspaceId,
      type: "handoff",
      title: args.title,
      body: args.body,
      href: args.href,
    });
  },
});

export const recordFailure = internalMutation({
  args: { workspaceId: v.id("workspaces"), message: v.string() },
  handler: async (ctx, args) => {
    await ctx.db.insert("systemEvents", {
      level: "warn",
      scope: "owner.alerts",
      workspaceId: args.workspaceId,
      message: args.message.slice(0, 300),
    });
  },
});
