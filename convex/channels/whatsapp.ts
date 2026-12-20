import { v } from "convex/values";
import { getAuthUserId } from "@convex-dev/auth/server";
import { action } from "../_generated/server";
import { internal } from "../_generated/api";
import { decrypt } from "../lib/crypto";
import { WHATSAPP_WINDOW_CLOSED_MESSAGE, isWithinServiceWindow } from "../lib/whatsapp";
import { buildTemplatePayload, buildTextPayload, sendWhatsAppPayload } from "./whatsappApi";

type SendContext = {
  conversationId: string;
  botId: string;
  workspaceId: string;
  channelId: string;
  phoneNumberId: string;
  to: string;
  lastCustomerMessageAt: number | null;
  secret: { ciphertext: string; iv: string };
};

async function decryptToken(secret: { ciphertext: string; iv: string }): Promise<string> {
  try {
    return await decrypt(secret);
  } catch {
    throw new Error("WhatsApp is not configured: set ENCRYPTION_KEY in the Convex deployment environment.");
  }
}

export const sendMessage = action({
  args: { conversationId: v.id("conversations"), text: v.string() },
  handler: async (
    ctx,
    args,
  ): Promise<{ messageId: string; channelMessageId: string }> => {
    const userId = await getAuthUserId(ctx);
    if (!userId) throw new Error("Sign in to continue.");
    const text = args.text.trim();
    if (!text) throw new Error("Write a reply first.");
    if (text.length > 4096) throw new Error("Keep the WhatsApp message under 4096 characters.");

    const context: SendContext = await ctx.runQuery(internal.channels.whatsappInternal.getSendContext, {
      conversationId: args.conversationId,
      userId,
    });
    if (!isWithinServiceWindow(context.lastCustomerMessageAt)) {
      throw new Error(WHATSAPP_WINDOW_CLOSED_MESSAGE);
    }
    const accessToken = await decryptToken(context.secret);
    const result = await sendWhatsAppPayload({
      phoneNumberId: context.phoneNumberId,
      accessToken,
      payload: buildTextPayload(context.to, text),
    });
    const messageId: string = await ctx.runMutation(internal.channels.whatsappInternal.recordOutbound, {
      conversationId: args.conversationId,
      botId: context.botId as never,
      role: "owner",
      content: text,
      channelMessageId: result.messageId,
    });
    return { messageId, channelMessageId: result.messageId };
  },
});

export const sendTemplate = action({
  args: {
    conversationId: v.id("conversations"),
    templateName: v.string(),
    languageCode: v.string(),
    bodyParams: v.optional(v.array(v.string())),
  },
  handler: async (
    ctx,
    args,
  ): Promise<{ messageId: string; channelMessageId: string }> => {
    const userId = await getAuthUserId(ctx);
    if (!userId) throw new Error("Sign in to continue.");
    const templateName = args.templateName.trim();
    if (!/^[a-z0-9_]{1,512}$/.test(templateName)) {
      throw new Error("Enter the template name in lowercase letters and underscores.");
    }
    const languageCode = args.languageCode.trim();
    if (!/^[a-z]{2}(?:_[A-Z]{2})?$/.test(languageCode)) {
      throw new Error("Enter a language code like en_US.");
    }
    const bodyParams = (args.bodyParams ?? []).map((value) => value.slice(0, 1024));
    if (bodyParams.length > 10) throw new Error("A template can take at most 10 values.");

    const context: SendContext = await ctx.runQuery(internal.channels.whatsappInternal.getSendContext, {
      conversationId: args.conversationId,
      userId,
    });
    const accessToken = await decryptToken(context.secret);
    const result = await sendWhatsAppPayload({
      phoneNumberId: context.phoneNumberId,
      accessToken,
      payload: buildTemplatePayload(context.to, templateName, languageCode, bodyParams),
    });
    const messageId: string = await ctx.runMutation(internal.channels.whatsappInternal.recordOutbound, {
      conversationId: args.conversationId,
      botId: context.botId as never,
      role: "owner",
      content: `[Template: ${templateName}]`,
      channelMessageId: result.messageId,
    });
    return { messageId, channelMessageId: result.messageId };
  },
});
