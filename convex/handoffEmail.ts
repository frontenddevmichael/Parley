import { v } from "convex/values";
import { internalAction } from "./_generated/server";
import { internal } from "./_generated/api";

export const sendHandoffEmail = internalAction({
  args: {
    workspaceId: v.id("workspaces"),
    botId: v.id("bots"),
    conversationId: v.id("conversations"),
    question: v.string(),
  },
  handler: async (ctx, args): Promise<{ sent: boolean; reason?: string }> => {
    const apiKey = process.env.RESEND_API_KEY;
    const siteUrl = process.env.SITE_URL;
    if (!apiKey || !siteUrl) {
      return { sent: false, reason: "Email is not configured." };
    }
    const recipients: Array<{ email: string; name: string | null }> = await ctx.runQuery(
      internal.handoffEmailInternal.ownerRecipients,
      { workspaceId: args.workspaceId },
    );
    if (recipients.length === 0) return { sent: false, reason: "No owner email address." };
    const from = process.env.NOTIFY_FROM_EMAIL ?? "Parley <notifications@parley.app>";
    const link = `${siteUrl.replace(/\/$/, "")}/app/inbox/${args.conversationId}`;
    const subject = "A customer needs your answer";
    const html =
      `<p>A customer asked something Parley could not answer:</p>` +
      `<blockquote>${escapeHtml(args.question.slice(0, 500))}</blockquote>` +
      `<p><a href="${link}">Open the chat in Parley</a></p>`;
    const response = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { "content-type": "application/json", authorization: `Bearer ${apiKey}` },
      body: JSON.stringify({ from, to: recipients.map((r) => r.email), subject, html }),
    });
    if (!response.ok) return { sent: false, reason: `Email provider returned ${response.status}.` };
    return { sent: true };
  },
});

export const sendInviteEmail = internalAction({
  args: {
    workspaceId: v.id("workspaces"),
    inviteId: v.id("invites"),
  },
  handler: async (ctx, args): Promise<{ sent: boolean; reason?: string }> => {
    const apiKey = process.env.RESEND_API_KEY;
    const siteUrl = process.env.SITE_URL;
    if (!apiKey || !siteUrl) {
      return { sent: false, reason: "Email is not configured." };
    }
    const invite = await ctx.runQuery(internal.handoffEmailInternal.inviteDetails, {
      inviteId: args.inviteId,
    });
    if (!invite || !invite.token) return { sent: false, reason: "Invite not found." };
    const from = process.env.NOTIFY_FROM_EMAIL ?? "Parley <notifications@parley.app>";
    const link = `${siteUrl.replace(/\/$/, "")}/invite/${invite.token}`;
    const inviter = invite.inviterName ? `${escapeHtml(invite.inviterName)} invited you` : "You were invited";
    const subject = `You're invited to join ${invite.workspaceName} on Parley`;
    const html =
      `<p>${inviter} to join <strong>${escapeHtml(invite.workspaceName)}</strong> on Parley as an ${escapeHtml(invite.role)}.</p>` +
      `<p><a href="${link}">Accept the invite</a></p>` +
      `<p>This invite expires on ${new Date(invite.expiresAt).toUTCString()}. If you were not expecting it, you can ignore this email.</p>`;
    const response = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { "content-type": "application/json", authorization: `Bearer ${apiKey}` },
      body: JSON.stringify({ from, to: [invite.email], subject, html }),
    });
    if (!response.ok) return { sent: false, reason: `Email provider returned ${response.status}.` };
    return { sent: true };
  },
});

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}
