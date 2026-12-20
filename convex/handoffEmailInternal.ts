import { v } from "convex/values";
import { internalQuery } from "./_generated/server";

export const inviteDetails = internalQuery({
  args: { inviteId: v.id("invites") },
  handler: async (ctx, args) => {
    const invite = await ctx.db.get(args.inviteId);
    if (!invite) return null;
    const workspace = await ctx.db.get(invite.workspaceId);
    if (!workspace) return null;
    const inviter = await ctx.db.get(invite.invitedBy);
    return {
      email: invite.email,
      role: invite.role,
      token: invite.token,
      workspaceName: workspace.name,
      inviterName: inviter?.name ?? null,
      expiresAt: invite.expiresAt,
    };
  },
});

export const ownerRecipients = internalQuery({
  args: { workspaceId: v.id("workspaces") },
  handler: async (ctx, args) => {
    const members = await ctx.db
      .query("memberships")
      .withIndex("by_workspace", (q) => q.eq("workspaceId", args.workspaceId))
      .collect();
    const recipients: Array<{ email: string; name: string | null }> = [];
    for (const member of members) {
      if (member.role !== "owner" && member.role !== "admin") continue;
      const user = await ctx.db.get(member.userId);
      if (user?.email) recipients.push({ email: user.email, name: user.name ?? null });
    }
    return recipients;
  },
});
