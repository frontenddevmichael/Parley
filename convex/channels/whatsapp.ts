import { v } from "convex/values";
import { getAuthUserId } from "../lib/identity";
import { action, mutation, query } from "../_generated/server";
import { internal } from "../_generated/api";
import type { Id } from "../_generated/dataModel";
import { requireBotAccess } from "../lib/authz";
import { decrypt, encrypt } from "../lib/crypto";
import { WHATSAPP_WINDOW_CLOSED_MESSAGE, isWithinServiceWindow } from "../lib/whatsapp";
import {
  buildAudioPayload,
  buildTemplatePayload,
  buildTextPayload,
  exchangeSignupCode,
  fetchPhoneNumberProfile,
  fetchWabaPhoneNumbers,
  sendWhatsAppPayload,
  uploadWhatsAppMedia,
} from "./whatsappApi";
import { MAX_AUDIO_BYTES, MAX_AUDIO_SECONDS, audioExtension, isAllowedAudioMime, normalizeAudioMime } from "../lib/transcribe";

const CONNECT_CONFIG_VARS = [
  "META_APP_ID",
  "META_APP_SECRET",
  "META_APP_CONFIG_ID",
  "META_VERIFY_TOKEN",
  "ENCRYPTION_KEY",
] as const;

function missingConnectConfig(): string[] {
  return CONNECT_CONFIG_VARS.filter((name) => !process.env[name]);
}

export const overview = query({
  args: { botId: v.id("bots") },
  handler: async (ctx, args) => {
    const { bot, membership } = await requireBotAccess(ctx, args.botId, "viewer");
    const channel = (
      await ctx.db
        .query("channels")
        .withIndex("by_bot", (q) => q.eq("botId", args.botId))
        .collect()
    ).find((row) => row.kind === "whatsapp");
    const recent = await ctx.db
      .query("conversations")
      .withIndex("by_workspace_lastMessage", (q) => q.eq("workspaceId", bot.workspaceId))
      .order("desc")
      .take(50);
    const lastConversation = recent.find(
      (row) => row.botId === args.botId && row.channel === "whatsapp",
    );
    const missing = missingConnectConfig();
    return {
      role: membership.role,
      channel: channel
        ? {
            status: channel.status,
            displayName: channel.displayName ?? null,
            phoneNumberId: channel.externalAccountId || null,
            error: channel.error ?? null,
          }
        : null,
      lastActivityAt: lastConversation?.lastMessageAt ?? null,
      configured: missing.length === 0,
      missing,
      appId: process.env.META_APP_ID ?? null,
      configId: process.env.META_APP_CONFIG_ID ?? null,
    };
  },
});

export const connect = action({
  args: {
    botId: v.id("bots"),
    code: v.string(),
    phoneNumberId: v.optional(v.string()),
    wabaId: v.optional(v.string()),
  },
  handler: async (
    ctx,
    args,
  ): Promise<{ channelId: string; displayName: string; phoneNumberId: string }> => {
    const userId = await getAuthUserId(ctx);
    if (!userId) throw new Error("Sign in to continue.");
    const code = args.code.trim();
    if (!code) throw new Error("WhatsApp did not return an authorization code. Try again.");
    const phoneArg = (args.phoneNumberId ?? "").trim();
    const wabaArg = (args.wabaId ?? "").trim();
    const hasPhone = /^\d{5,30}$/.test(phoneArg);
    const hasWaba = /^\d{5,30}$/.test(wabaArg);
    if (!hasPhone && !hasWaba) {
      throw new Error("WhatsApp did not return a phone number. Try again.");
    }
    const prepared: { botId: Id<"bots">; workspaceId: Id<"workspaces"> } = await ctx.runQuery(
      internal.channels.whatsappInternal.prepareConnect,
      { botId: args.botId, userId },
    );
    const missing = missingConnectConfig();
    if (missing.length > 0) {
      throw new Error(
        `WhatsApp is not configured: set ${missing.join(", ")} in the Convex deployment environment.`,
      );
    }
    const channelId: Id<"channels"> = await ctx.runMutation(
      internal.channels.whatsappInternal.markConnectPending,
      { botId: args.botId },
    );
    try {
      const token = await exchangeSignupCode({
        appId: process.env.META_APP_ID!,
        appSecret: process.env.META_APP_SECRET!,
        code,
      });
      let phoneNumberId = hasPhone ? phoneArg : "";
      if (!phoneNumberId) {
        const numbers = await fetchWabaPhoneNumbers({ wabaId: wabaArg, accessToken: token });
        if (numbers.length === 0) {
          throw new Error(
            "This WhatsApp Business Account has no phone number. Add and verify a number in WhatsApp Manager, then connect again.",
          );
        }
        phoneNumberId = numbers[0].id;
      }
      const profile = await fetchPhoneNumberProfile({ phoneNumberId, accessToken: token });
      const displayName =
        [profile.verifiedName, profile.displayPhoneNumber ? `(${profile.displayPhoneNumber})` : null]
          .filter(Boolean)
          .join(" ") || `WhatsApp ${phoneNumberId}`;
      const encrypted = await encrypt(token);
      await ctx.runMutation(internal.channels.whatsappInternal.finalizeConnect, {
        botId: prepared.botId,
        workspaceId: prepared.workspaceId,
        channelId,
        userId,
        phoneNumberId,
        displayName,
        ciphertext: encrypted.ciphertext,
        iv: encrypted.iv,
      });
      return { channelId, displayName, phoneNumberId };
    } catch (error) {
      const message =
        error instanceof Error ? error.message : "WhatsApp could not connect. Try again.";
      await ctx.runMutation(internal.channels.whatsappInternal.recordConnectError, {
        botId: args.botId,
        message,
      });
      throw new Error(message);
    }
  },
});

export const disconnect = mutation({
  args: { botId: v.id("bots") },
  handler: async (ctx, args): Promise<{ disconnected: boolean }> => {
    const { bot, membership } = await requireBotAccess(ctx, args.botId, "editor");
    const channel = (
      await ctx.db
        .query("channels")
        .withIndex("by_bot", (q) => q.eq("botId", args.botId))
        .collect()
    ).find((row) => row.kind === "whatsapp");
    if (!channel) return { disconnected: false };
    await ctx.db.patch(channel._id, { status: "disconnected", error: undefined });
    const secrets = await ctx.db
      .query("channelSecrets")
      .withIndex("by_owner", (q) =>
        q.eq("workspaceId", bot.workspaceId).eq("ownerRef", channel._id),
      )
      .collect();
    for (const row of secrets) await ctx.db.delete(row._id);
    await ctx.db.insert("activity", {
      workspaceId: bot.workspaceId,
      botId: bot._id,
      actor: "owner",
      actorUserId: membership.userId,
      action: "channel.disconnected",
      targetType: "channel",
      targetId: channel._id,
      summary: "Disconnected WhatsApp",
    });
    return { disconnected: true };
  },
});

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

export const createVoiceUpload = mutation({
  args: { conversationId: v.id("conversations") },
  handler: async (ctx, args): Promise<{ uploadUrl: string }> => {
    const conversation = await ctx.db.get(args.conversationId);
    if (!conversation) throw new Error("Conversation not found.");
    await requireBotAccess(ctx, conversation.botId, "editor");
    if (conversation.channel !== "whatsapp") throw new Error("Voice notes can only be sent on WhatsApp.");
    return { uploadUrl: await ctx.storage.generateUploadUrl() };
  },
});

export const sendVoiceNote = action({
  args: {
    conversationId: v.id("conversations"),
    storageId: v.id("_storage"),
    durationMs: v.optional(v.number()),
  },
  handler: async (
    ctx,
    args,
  ): Promise<{ messageId: string; channelMessageId: string }> => {
    const userId = await getAuthUserId(ctx);
    if (!userId) throw new Error("Sign in to continue.");
    if (args.durationMs !== undefined) {
      if (!Number.isFinite(args.durationMs) || args.durationMs <= 0) {
        throw new Error("That recording was not valid. Try again.");
      }
      if (args.durationMs > MAX_AUDIO_SECONDS * 1000) {
        throw new Error(`Keep voice notes under ${MAX_AUDIO_SECONDS} seconds.`);
      }
    }
    const context: SendContext = await ctx.runQuery(internal.channels.whatsappInternal.getSendContext, {
      conversationId: args.conversationId,
      userId,
    });
    if (!isWithinServiceWindow(context.lastCustomerMessageAt)) {
      throw new Error(WHATSAPP_WINDOW_CLOSED_MESSAGE);
    }
    const blob = await ctx.storage.get(args.storageId);
    if (!blob || blob.size === 0) throw new Error("That recording was not found. Try again.");
    if (blob.size > MAX_AUDIO_BYTES) throw new Error("Keep voice notes under 5 MB.");
    const mime = normalizeAudioMime(blob.type);
    if (!isAllowedAudioMime(mime)) throw new Error("That file is not a supported voice recording.");
    const accessToken = await decryptToken(context.secret);
    const uploaded = await uploadWhatsAppMedia({
      phoneNumberId: context.phoneNumberId,
      accessToken,
      audio: new Blob([await blob.arrayBuffer()], { type: mime }),
      filename: `voice.${audioExtension(mime)}`,
      mimeType: mime,
    });
    const result = await sendWhatsAppPayload({
      phoneNumberId: context.phoneNumberId,
      accessToken,
      payload: buildAudioPayload(context.to, uploaded.mediaId),
    });
    const messageId: string = await ctx.runMutation(internal.channels.whatsappInternal.recordOutbound, {
      conversationId: args.conversationId,
      botId: context.botId as never,
      role: "owner",
      content: "[Voice note]",
      channelMessageId: result.messageId,
      audioStorageId: args.storageId,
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
