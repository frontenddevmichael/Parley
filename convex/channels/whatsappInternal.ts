import { v } from "convex/values";
import { internalAction, internalMutation, internalQuery } from "../_generated/server";
import type { QueryCtx } from "../_generated/server";
import { internal } from "../_generated/api";
import type { Id } from "../_generated/dataModel";
import { requireBotAccessForUser } from "../lib/authz";
import { decrypt } from "../lib/crypto";
import { WHATSAPP_WINDOW_CLOSED_MESSAGE, isWithinServiceWindow } from "../lib/whatsapp";
import { escalationMessage } from "../lib/answerCore";
import { normalizeAudioMime, transcribeAudio, transcriptionConfigured } from "../lib/transcribe";
import { buildTextPayload, downloadWhatsAppMedia, sendWhatsAppPayload } from "./whatsappApi";

async function secretFor(
  ctx: QueryCtx,
  workspaceId: Id<"workspaces">,
  channelId: Id<"channels">,
): Promise<{ ciphertext: string; iv: string } | null> {
  const row = await ctx.db
    .query("channelSecrets")
    .withIndex("by_owner", (q) => q.eq("workspaceId", workspaceId).eq("ownerRef", channelId))
    .first();
  return row ? { ciphertext: row.ciphertext, iv: row.iv } : null;
}

export const logWebhookEvent = internalMutation({
  args: {
    level: v.union(v.literal("info"), v.literal("warn"), v.literal("error")),
    message: v.string(),
  },
  handler: async (ctx, args) => {
    await ctx.db.insert("systemEvents", {
      level: args.level,
      scope: "whatsapp.webhook",
      message: args.message.slice(0, 300),
    });
  },
});

export const ingestMessage = internalMutation({
  args: {
    phoneNumberId: v.string(),
    messageId: v.string(),
    from: v.string(),
    profileName: v.optional(v.string()),
    text: v.string(),
    audioStorageId: v.optional(v.id("_storage")),
    transcribeFallback: v.optional(v.boolean()),
  },
  handler: async (
    ctx,
    args,
  ): Promise<{
    status: "answer" | "paused" | "duplicate" | "no_channel" | "escalated";
    conversationId?: Id<"conversations">;
  }> => {
    const text = args.text.trim().slice(0, 4096);
    if (!text && !args.audioStorageId) {
      return { status: "duplicate" };
    }

    const seen = await ctx.db
      .query("messages")
      .withIndex("by_channelMessage", (q) => q.eq("channelMessageId", args.messageId))
      .first();
    if (seen) return { status: "duplicate" };

    const channel = await ctx.db
      .query("channels")
      .withIndex("by_external", (q) =>
        q.eq("kind", "whatsapp").eq("externalAccountId", args.phoneNumberId),
      )
      .first();
    if (!channel || channel.status !== "connected") {
      await ctx.db.insert("systemEvents", {
        level: "warn",
        scope: "whatsapp.webhook",
        message: "Ignored a WhatsApp message for an unknown or disconnected number.",
      });
      return { status: "no_channel" };
    }

    const bot = await ctx.db.get(channel.botId);
    if (!bot) {
      await ctx.db.insert("systemEvents", {
        level: "warn",
        scope: "whatsapp.webhook",
        message: "Ignored a WhatsApp message because its bot no longer exists.",
      });
      return { status: "no_channel" };
    }

    const now = Date.now();
    const preview = text.slice(0, 140);
    let conversation = await ctx.db
      .query("conversations")
      .withIndex("by_bot_external", (q) =>
        q.eq("botId", bot._id).eq("channel", "whatsapp").eq("externalId", args.from),
      )
      .first();
    if (!conversation) {
      const conversationId = await ctx.db.insert("conversations", {
        botId: bot._id,
        workspaceId: bot.workspaceId,
        channel: "whatsapp",
        externalId: args.from,
        visitor: {
          label: args.profileName?.trim() || args.from,
          phone: args.from,
        },
        status: "open",
        resolvedByBot: false,
        lastMessageAt: now,
        lastCustomerMessageAt: now,
        lastMessagePreview: preview,
        unreadForOwner: 0,
      });
      conversation = (await ctx.db.get(conversationId))!;
    }

    await ctx.db.insert("messages", {
      conversationId: conversation._id,
      botId: bot._id,
      role: "customer",
      content: text || "[Customer sent a voice note]",
      channelMessageId: args.messageId,
      ...(args.audioStorageId ? { audioStorageId: args.audioStorageId } : {}),
    });

    if (conversation.status === "owner" || conversation.status === "handoff") {
      await ctx.db.patch(conversation._id, {
        lastMessageAt: now,
        lastCustomerMessageAt: now,
        lastMessagePreview: preview,
        unreadForOwner: conversation.unreadForOwner + 1,
      });
      return { status: "paused", conversationId: conversation._id };
    }

    if (args.transcribeFallback) {
      // No transcript: hand off plainly so the team can listen to the stored audio and reply.
      const fallbackText = text || "[Customer sent a voice note]";
      const fallback = escalationMessage("en");
      await ctx.db.patch(conversation._id, {
        status: "handoff",
        resolvedByBot: false,
        lastMessageAt: now,
        lastCustomerMessageAt: now,
        lastMessagePreview: fallbackText.slice(0, 140),
        unreadForOwner: conversation.unreadForOwner + 1,
      });
      await ctx.db.insert("messages", {
        conversationId: conversation._id,
        botId: bot._id,
        role: "bot",
        content: fallback,
        streaming: false,
        meta: { decision: "escalated" },
      });
      const openQuestions = await ctx.db
        .query("unansweredQuestions")
        .withIndex("by_bot_status", (q) => q.eq("botId", bot._id).eq("status", "open"))
        .collect();
      const match = openQuestions.find((row) => row.question.trim().toLowerCase() === fallbackText.toLowerCase());
      if (match) {
        await ctx.db.patch(match._id, { count: match.count + 1 });
      } else {
        await ctx.db.insert("unansweredQuestions", {
          botId: bot._id,
          workspaceId: bot.workspaceId,
          conversationId: conversation._id,
          question: fallbackText,
          status: "open",
          count: 1,
        });
      }
      const members = await ctx.db
        .query("memberships")
        .withIndex("by_workspace", (q) => q.eq("workspaceId", bot.workspaceId))
        .collect();
      for (const member of members) {
        if (member.role !== "owner" && member.role !== "admin") continue;
        const profile = await ctx.db
          .query("userProfiles")
          .withIndex("by_user", (q) => q.eq("userId", member.userId))
          .unique();
        if (profile?.notify && !profile.notify.inApp) continue;
        await ctx.db.insert("notifications", {
          userId: member.userId,
          workspaceId: bot.workspaceId,
          type: "handoff",
          title: "A customer needs your answer",
          body: fallbackText.slice(0, 120),
          href: `/app/inbox/${conversation._id}`,
        });
      }
      return { status: "escalated", conversationId: conversation._id };
    }

    await ctx.db.patch(conversation._id, {
      status: "open",
      resolvedByBot: false,
      lastMessageAt: now,
      lastCustomerMessageAt: now,
      lastMessagePreview: preview,
    });

    // Vitest drives the answer action directly so scheduled work does not outlive a test.
    if (process.env.VITEST !== "true") {
      await ctx.scheduler.runAfter(0, internal.answer.respond, {
        botId: bot._id,
        question: text,
        conversationId: conversation._id,
      });
    }
    return { status: "answer", conversationId: conversation._id };
  },
});

export const audioContext = internalQuery({
  args: { phoneNumberId: v.string() },
  handler: async (ctx, args) => {
    const channel = await ctx.db
      .query("channels")
      .withIndex("by_external", (q) =>
        q.eq("kind", "whatsapp").eq("externalAccountId", args.phoneNumberId),
      )
      .first();
    if (!channel || channel.status !== "connected") return null;
    const bot = await ctx.db.get(channel.botId);
    if (!bot) return null;
    const secret = await secretFor(ctx, bot.workspaceId, channel._id);
    if (!secret) return null;
    return { secret };
  },
});

/** Download a WhatsApp voice note, transcribe it when configured, then store it as a message. */
export const ingestAudioMessage = internalAction({
  args: {
    phoneNumberId: v.string(),
    messageId: v.string(),
    from: v.string(),
    profileName: v.optional(v.string()),
    audio: v.object({ id: v.string(), mimeType: v.string() }),
  },
  handler: async (ctx, args): Promise<void> => {
    const context: { secret: { ciphertext: string; iv: string } } | null = await ctx.runQuery(
      internal.channels.whatsappInternal.audioContext,
      { phoneNumberId: args.phoneNumberId },
    );
    if (!context) {
      await ctx.runMutation(internal.channels.whatsappInternal.ingestMessage, {
        phoneNumberId: args.phoneNumberId,
        messageId: args.messageId,
        from: args.from,
        ...(args.profileName ? { profileName: args.profileName } : {}),
        text: "[Customer sent a voice note]",
        transcribeFallback: true,
      });
      return;
    }

    let audioStorageId: Id<"_storage"> | undefined;
    let transcript: string | null = null;
    let accessToken: string | null = null;
    try {
      accessToken = await decrypt(context.secret);
    } catch {
      accessToken = null;
    }
    if (accessToken) {
      try {
        const media = await downloadWhatsAppMedia({ mediaId: args.audio.id, accessToken });
        const mime = normalizeAudioMime(media.mimeType) || "audio/ogg";
        const bytes = await media.blob.arrayBuffer();
        const blob = new Blob([bytes], { type: mime });
        audioStorageId = await ctx.storage.store(blob);
        if (transcriptionConfigured()) {
          try {
            const text = await transcribeAudio({ audio: blob, mime });
            transcript = text.trim() ? text.trim() : null;
          } catch (error) {
            await ctx.runMutation(internal.channels.whatsappInternal.logWebhookEvent, {
              level: "warn",
              message: `Could not transcribe a WhatsApp voice note: ${
                error instanceof Error ? error.message.slice(0, 160) : "unknown error"
              }`,
            });
          }
        }
      } catch (error) {
        await ctx.runMutation(internal.channels.whatsappInternal.logWebhookEvent, {
          level: "warn",
          message: `Could not download a WhatsApp voice note: ${
            error instanceof Error ? error.message.slice(0, 160) : "unknown error"
          }`,
        });
      }
    }

    await ctx.runMutation(internal.channels.whatsappInternal.ingestMessage, {
      phoneNumberId: args.phoneNumberId,
      messageId: args.messageId,
      from: args.from,
      ...(args.profileName ? { profileName: args.profileName } : {}),
      text: transcript ?? "[Customer sent a voice note]",
      ...(audioStorageId ? { audioStorageId } : {}),
      transcribeFallback: !transcript,
    });
  },
});

/** Authz check before connect runs platform calls. */
export const prepareConnect = internalQuery({
  args: { botId: v.id("bots"), userId: v.id("users") },
  handler: async (ctx, args) => {
    const { bot } = await requireBotAccessForUser(ctx, args.botId, args.userId, "editor");
    return { botId: bot._id, workspaceId: bot.workspaceId };
  },
});

export const markConnectPending = internalMutation({
  args: { botId: v.id("bots") },
  handler: async (ctx, args): Promise<Id<"channels">> => {
    const existing = (
      await ctx.db
        .query("channels")
        .withIndex("by_bot", (q) => q.eq("botId", args.botId))
        .collect()
    ).find((row) => row.kind === "whatsapp");
    if (existing) {
      await ctx.db.patch(existing._id, { status: "pending", error: undefined });
      return existing._id;
    }
    return await ctx.db.insert("channels", {
      botId: args.botId,
      kind: "whatsapp",
      status: "pending",
      externalAccountId: "",
    });
  },
});

export const recordConnectError = internalMutation({
  args: { botId: v.id("bots"), message: v.string() },
  handler: async (ctx, args) => {
    const message = args.message.slice(0, 300);
    const bot = await ctx.db.get(args.botId);
    const existing = (
      await ctx.db
        .query("channels")
        .withIndex("by_bot", (q) => q.eq("botId", args.botId))
        .collect()
    ).find((row) => row.kind === "whatsapp");
    if (existing) {
      await ctx.db.patch(existing._id, { status: "error", error: message });
    } else {
      await ctx.db.insert("channels", {
        botId: args.botId,
        kind: "whatsapp",
        status: "error",
        externalAccountId: "",
        error: message,
      });
    }
    await ctx.db.insert("systemEvents", {
      level: "warn",
      scope: "whatsapp.connect",
      ...(bot ? { workspaceId: bot.workspaceId } : {}),
      message,
    });
  },
});

export const finalizeConnect = internalMutation({
  args: {
    botId: v.id("bots"),
    workspaceId: v.id("workspaces"),
    channelId: v.id("channels"),
    userId: v.id("users"),
    phoneNumberId: v.string(),
    displayName: v.string(),
    ciphertext: v.string(),
    iv: v.string(),
  },
  handler: async (ctx, args) => {
    await ctx.db.patch(args.channelId, {
      status: "connected",
      externalAccountId: args.phoneNumberId,
      displayName: args.displayName,
      error: undefined,
    });
    const secret = await ctx.db
      .query("channelSecrets")
      .withIndex("by_owner", (q) =>
        q.eq("workspaceId", args.workspaceId).eq("ownerRef", args.channelId),
      )
      .first();
    if (secret) {
      await ctx.db.patch(secret._id, { ciphertext: args.ciphertext, iv: args.iv });
    } else {
      await ctx.db.insert("channelSecrets", {
        workspaceId: args.workspaceId,
        ownerRef: args.channelId,
        ciphertext: args.ciphertext,
        iv: args.iv,
      });
    }
    await ctx.db.insert("activity", {
      workspaceId: args.workspaceId,
      botId: args.botId,
      actor: "owner",
      actorUserId: args.userId,
      action: "channel.connected",
      targetType: "channel",
      targetId: args.channelId,
      summary: `Connected WhatsApp (${args.displayName})`,
    });
  },
});

/** Context for a public send action. Enforces editor access and returns the encrypted token. */
export const getSendContext = internalQuery({
  args: { conversationId: v.id("conversations"), userId: v.id("users") },
  handler: async (ctx, args) => {
    const conversation = await ctx.db.get(args.conversationId);
    if (!conversation) throw new Error("Conversation not found.");
    await requireBotAccessForUser(ctx, conversation.botId, args.userId, "editor");
    if (conversation.channel !== "whatsapp") {
      throw new Error("This conversation is not on WhatsApp.");
    }
    const to = conversation.externalId ?? conversation.visitor.phone;
    if (!to) throw new Error("This conversation has no WhatsApp number.");
    const channels = await ctx.db
      .query("channels")
      .withIndex("by_bot", (q) => q.eq("botId", conversation.botId))
      .collect();
    const channel = channels.find((row) => row.kind === "whatsapp" && row.status === "connected");
    if (!channel) {
      const existing = channels.find((row) => row.kind === "whatsapp");
      throw new Error(
        existing?.error
          ? `WhatsApp is not connected: ${existing.error}`
          : "WhatsApp is not connected. Connect it on the Channels screen.",
      );
    }
    const secret = await secretFor(ctx, conversation.workspaceId, channel._id);
    if (!secret) {
      throw new Error("WhatsApp is not connected yet. Connect it on the Channels screen.");
    }
    return {
      conversationId: conversation._id,
      botId: conversation.botId,
      workspaceId: conversation.workspaceId,
      channelId: channel._id,
      phoneNumberId: channel.externalAccountId,
      to,
      lastCustomerMessageAt: conversation.lastCustomerMessageAt ?? null,
      secret,
    };
  },
});

export const recordOutbound = internalMutation({
  args: {
    conversationId: v.id("conversations"),
    botId: v.id("bots"),
    role: v.union(v.literal("owner"), v.literal("bot")),
    content: v.string(),
    channelMessageId: v.string(),
    audioStorageId: v.optional(v.id("_storage")),
  },
  handler: async (ctx, args) => {
    const now = Date.now();
    const messageId = await ctx.db.insert("messages", {
      conversationId: args.conversationId,
      botId: args.botId,
      role: args.role,
      content: args.content,
      channelMessageId: args.channelMessageId,
      ...(args.audioStorageId ? { audioStorageId: args.audioStorageId } : {}),
    });
    await ctx.db.patch(args.conversationId, {
      lastMessageAt: now,
      lastMessagePreview: args.content.slice(0, 140),
      unreadForOwner: 0,
    });
    return messageId;
  },
});

/** Context for sending a stored message (bot answer or owner reply) to WhatsApp. */
export const getDeliveryContext = internalQuery({
  args: { conversationId: v.id("conversations"), messageId: v.id("messages") },
  handler: async (ctx, args) => {
    const conversation = await ctx.db.get(args.conversationId);
    const message = await ctx.db.get(args.messageId);
    if (!conversation || !message) return null;
    const channels = await ctx.db
      .query("channels")
      .withIndex("by_bot", (q) => q.eq("botId", conversation.botId))
      .collect();
    const channel = channels.find((row) => row.kind === "whatsapp");
    return {
      content: message.content,
      workspaceId: conversation.workspaceId,
      to: (conversation.externalId ?? conversation.visitor.phone ?? null) as string | null,
      lastCustomerMessageAt: conversation.lastCustomerMessageAt ?? null,
      channel: channel
        ? {
            id: channel._id,
            phoneNumberId: channel.externalAccountId,
            connected: channel.status === "connected",
            error: channel.error ?? null,
          }
        : null,
      secret: channel ? await secretFor(ctx, conversation.workspaceId, channel._id) : null,
    };
  },
});

export const markDelivered = internalMutation({
  args: {
    conversationId: v.id("conversations"),
    messageId: v.id("messages"),
    channelMessageId: v.string(),
  },
  handler: async (ctx, args) => {
    await ctx.db.patch(args.messageId, { channelMessageId: args.channelMessageId });
    await ctx.db.patch(args.conversationId, { lastMessageAt: Date.now() });
  },
});

export const recordDeliveryFailure = internalMutation({
  args: {
    conversationId: v.id("conversations"),
    channelId: v.optional(v.id("channels")),
    message: v.string(),
    setChannelError: v.optional(v.boolean()),
  },
  handler: async (ctx, args) => {
    const conversation = await ctx.db.get(args.conversationId);
    if (!conversation) return;
    await ctx.db.insert("systemEvents", {
      level: "warn",
      scope: "whatsapp.send",
      workspaceId: conversation.workspaceId,
      message: args.message.slice(0, 300),
    });
    await ctx.db.insert("messages", {
      conversationId: args.conversationId,
      botId: conversation.botId,
      role: "system",
      content: args.message.slice(0, 300),
    });
    if (args.channelId && args.setChannelError) {
      await ctx.db.patch(args.channelId, { status: "error", error: args.message.slice(0, 300) });
    }
  },
});

/** Queue delivery of a bot answer for WhatsApp conversations. No-op for other channels. */
export const queueReply = internalMutation({
  args: {
    conversationId: v.id("conversations"),
    messageId: v.id("messages"),
  },
  handler: async (ctx, args) => {
    const conversation = await ctx.db.get(args.conversationId);
    if (!conversation || conversation.channel !== "whatsapp" || conversation.status === "resolved") {
      return;
    }
    if (process.env.VITEST === "true") return;
    await ctx.scheduler.runAfter(0, internal.channels.whatsappInternal.deliverMessage, {
      conversationId: args.conversationId,
      messageId: args.messageId,
    });
  },
});

/** Internal action: send a stored bot answer or owner reply to WhatsApp inside the 24-hour window. */
export const deliverMessage = internalAction({
  args: { conversationId: v.id("conversations"), messageId: v.id("messages") },
  handler: async (ctx, args): Promise<{ sent: boolean; error?: string }> => {
    const context: {
      content: string;
      workspaceId: Id<"workspaces">;
      to: string | null;
      lastCustomerMessageAt: number | null;
      channel: { id: Id<"channels">; phoneNumberId: string; connected: boolean; error: string | null } | null;
      secret: { ciphertext: string; iv: string } | null;
    } | null = await ctx.runQuery(internal.channels.whatsappInternal.getDeliveryContext, args);
    if (!context) return { sent: false };

    const fail = async (message: string, setChannelError = false) => {
      await ctx.runMutation(internal.channels.whatsappInternal.recordDeliveryFailure, {
        conversationId: args.conversationId,
        ...(context.channel ? { channelId: context.channel.id } : {}),
        message,
        ...(setChannelError ? { setChannelError: true } : {}),
      });
      return { sent: false, error: message };
    };

    if (!context.channel || !context.channel.connected) {
      return await fail(
        context.channel?.error
          ? `WhatsApp is not connected: ${context.channel.error}`
          : "WhatsApp is not connected. Connect it on the Channels screen.",
      );
    }
    if (!context.to) return await fail("This conversation has no WhatsApp number.");
    if (!context.secret) {
      return await fail("WhatsApp is not connected yet. Connect it on the Channels screen.");
    }
    if (!isWithinServiceWindow(context.lastCustomerMessageAt)) {
      return await fail(WHATSAPP_WINDOW_CLOSED_MESSAGE);
    }

    let accessToken: string;
    try {
      accessToken = await decrypt(context.secret);
    } catch {
      return await fail("WhatsApp is not configured: set ENCRYPTION_KEY in the Convex deployment environment.");
    }

    try {
      const result = await sendWhatsAppPayload({
        phoneNumberId: context.channel.phoneNumberId,
        accessToken,
        payload: buildTextPayload(context.to, context.content),
      });
      await ctx.runMutation(internal.channels.whatsappInternal.markDelivered, {
        conversationId: args.conversationId,
        messageId: args.messageId,
        channelMessageId: result.messageId,
      });
      return { sent: true };
    } catch (error) {
      const message = error instanceof Error ? error.message : "WhatsApp could not send the message.";
      const tokenRejected = message.startsWith("WhatsApp rejected the access token");
      return await fail(message, tokenRejected);
    }
  },
});
