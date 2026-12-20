import { v } from "convex/values";
import { internalAction } from "./_generated/server";
import { internal } from "./_generated/api";
import { decrypt } from "./lib/crypto";
import { normalizeOwnerPhone } from "./lib/whatsapp";
import { buildTemplatePayload, sendWhatsAppPayload } from "./channels/whatsappApi";
import type { AlertRecipient } from "./ownerAlertsInternal";

type AlertContext = {
  workspaceName: string;
  recipients: AlertRecipient[];
  channel: { phoneNumberId: string; secret: { ciphertext: string; iv: string } } | null;
};

/**
 * Notify owners and admins about a handoff: in-app always (per preference),
 * WhatsApp template when an approved template, a connected number, and an
 * owner phone exist; otherwise email is the fallback.
 */
export const notifyHandoff = internalAction({
  args: {
    workspaceId: v.id("workspaces"),
    botId: v.id("bots"),
    conversationId: v.id("conversations"),
    question: v.string(),
  },
  handler: async (ctx, args): Promise<{ whatsapp: number; email: boolean; inApp: number }> => {
    const context: AlertContext = await ctx.runQuery(internal.ownerAlertsInternal.alertContext, {
      workspaceId: args.workspaceId,
    });
    const title = "A customer needs your answer";
    const body = args.question.slice(0, 120);
    const href = `/app/inbox/${args.conversationId}`;

    let inApp = 0;
    for (const recipient of context.recipients) {
      if (!recipient.notify.inApp) continue;
      await ctx.runMutation(internal.ownerAlertsInternal.createInApp, {
        userId: recipient.userId as never,
        workspaceId: args.workspaceId,
        title,
        body,
        href,
      });
      inApp += 1;
    }

    const templateName = process.env.WHATSAPP_OWNER_TEMPLATE?.trim() ?? "";
    const language = process.env.WHATSAPP_OWNER_TEMPLATE_LANG?.trim() || "en_US";
    const siteUrl = (process.env.SITE_URL ?? "").replace(/\/$/, "");
    const targets = context.recipients.filter(
      (recipient) => recipient.notify.whatsapp && recipient.phone && normalizeOwnerPhone(recipient.phone),
    );
    let whatsapp = 0;

    if (templateName && context.channel && targets.length > 0) {
      let accessToken: string | null = null;
      try {
        accessToken = await decrypt(context.channel.secret);
      } catch {
        accessToken = null;
      }
      if (accessToken) {
        for (const recipient of targets) {
          const to = normalizeOwnerPhone(recipient.phone ?? "");
          if (!to) continue;
          try {
            await sendWhatsAppPayload({
              phoneNumberId: context.channel.phoneNumberId,
              accessToken,
              payload: buildTemplatePayload(to, templateName, language, [
                context.workspaceName,
                args.question.slice(0, 180),
                siteUrl ? `${siteUrl}${href}` : "Open Parley to reply",
              ]),
            });
            whatsapp += 1;
          } catch (error) {
            await ctx.runMutation(internal.ownerAlertsInternal.recordFailure, {
              workspaceId: args.workspaceId,
              message: `WhatsApp owner alert failed: ${
                error instanceof Error ? error.message : "unknown error"
              }`,
            });
          }
        }
      }
    }

    let email = false;
    if (targets.length === 0 || whatsapp < targets.length) {
      try {
        const result: { sent: boolean } = await ctx.runAction(internal.handoffEmail.sendHandoffEmail, {
          workspaceId: args.workspaceId,
          botId: args.botId,
          conversationId: args.conversationId,
          question: args.question,
        });
        email = result.sent;
      } catch {
        email = false;
      }
    }
    return { whatsapp, email, inApp };
  },
});
