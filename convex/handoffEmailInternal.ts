import { v } from "convex/values";
import { internalQuery } from "./_generated/server";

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
