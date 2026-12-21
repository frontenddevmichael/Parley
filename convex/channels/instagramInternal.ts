import { v } from "convex/values";
import { internalAction, internalMutation, internalQuery } from "../_generated/server";
import type { QueryCtx } from "../_generated/server";
import { internal } from "../_generated/api";
import type { Id } from "../_generated/dataModel";
import { requireBotAccessForUser } from "../lib/authz";
import { decrypt } from "../lib/crypto";
import { INSTAGRAM_WINDOW_CLOSED_MESSAGE } from "../lib/instagram";
import { isWithinServiceWindow } from "../lib/whatsapp";
import { sendInstagramMessage } from "./instagramApi";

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
      scope: "instagram.webhook",
      message: args.message.slice(0, 300),
    });
  },
});

export const ingestMessage = internalMutation({
  args: {
    accountId: v.string(),
    messageId: v.string(),
    from: v.string(),
    profileName: v.optional(v.string()),
    text: v.string(),
  },
  handler: async (
    ctx,
    args,
  ): Promise<{
    status: "answer" | "paused" | "duplicate" | "no_channel";
    conversationId?: Id<"conversations">;
  }> => {
    const text = args.text.trim().slice(0, 1000);
    if (!text) return { status: "duplicate" };

    const seen = await ctx.db
      .query("messages")
      .withIndex("by_channelMessage", (q) => q.eq("channelMessageId", args.messageId))
      .first();
    if (seen) return { status: "duplicate" };

    const channel = await ctx.db
      .query("channels")
      .withIndex("by_external", (q) =>
        q.eq("kind", "instagram").eq("externalAccountId", args.accountId),
      )
      .first();
    if (!channel || channel.status !== "connected") {
      await ctx.db.insert("systemEvents", {
        level: "warn",
        scope: "instagram.webhook",
        message: "Ignored an Instagram message for an unknown or disconnected account.",
      });
      return { status: "no_channel" };
    }

    const bot = await ctx.db.get(channel.botId);
    if (!bot) {
      await ctx.db.insert("systemEvents", {
        level: "warn",
        scope: "instagram.webhook",
        message: "Ignored an Instagram message because its bot no longer exists.",
      });
      return { status: "no_channel" };
    }

    const now = Date.now();
    const preview = text.slice(0, 140);
    let conversation = await ctx.db
      .query("conversations")
      .withIndex("by_bot_external", (q) =>
        q.eq("botId", bot._id).eq("channel", "instagram").eq("externalId", args.from),
      )
      .first();
    if (!conversation) {
      const conversationId = await ctx.db.insert("conversations", {
        botId: bot._id,
        workspaceId: bot.workspaceId,
        channel: "instagram",
        externalId: args.from,
        visitor: { label: args.profileName?.trim() || "Instagram user" },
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
      content: text,
      channelMessageId: args.messageId,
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
    ).find((row) => row.kind === "instagram");
    if (existing) {
      await ctx.db.patch(existing._id, { status: "pending", error: undefined });
      return existing._id;
    }
    return await ctx.db.insert("channels", {
      botId: args.botId,
      kind: "instagram",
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
    ).find((row) => row.kind === "instagram");
    if (existing) {
      await ctx.db.patch(existing._id, { status: "error", error: message });
    } else {
      await ctx.db.insert("channels", {
        botId: args.botId,
        kind: "instagram",
        status: "error",
        externalAccountId: "",
        error: message,
      });
    }
    await ctx.db.insert("systemEvents", {
      level: "warn",
      scope: "instagram.connect",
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
    accountId: v.string(),
    displayName: v.string(),
    ciphertext: v.string(),
    iv: v.string(),
  },
  handler: async (ctx, args) => {
    await ctx.db.patch(args.channelId, {
      status: "connected",
      externalAccountId: args.accountId,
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
      summary: `Connected Instagram (${args.displayName})`,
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
    if (conversation.channel !== "instagram") {
      throw new Error("This conversation is not on Instagram.");
    }
    const to = conversation.externalId;
    if (!to) throw new Error("This conversation has no Instagram account to reply to.");
    const channels = await ctx.db
      .query("channels")
      .withIndex("by_bot", (q) => q.eq("botId", conversation.botId))
      .collect();
    const channel = channels.find((row) => row.kind === "instagram" && row.status === "connected");
    if (!channel) {
      const existing = channels.find((row) => row.kind === "instagram");
      throw new Error(
        existing?.error
          ? `Instagram is not connected: ${existing.error}`
          : "Instagram is not connected. Connect it on the Channels screen.",
      );
    }
    const secret = await secretFor(ctx, conversation.workspaceId, channel._id);
    if (!secret) {
      throw new Error("Instagram is not connected yet. Connect it on the Channels screen.");
    }
    return {
      conversationId: conversation._id,
      botId: conversation.botId,
      workspaceId: conversation.workspaceId,
      channelId: channel._id,
      accountId: channel.externalAccountId,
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
  },
  handler: async (ctx, args) => {
    const now = Date.now();
    const messageId = await ctx.db.insert("messages", {
      conversationId: args.conversationId,
      botId: args.botId,
      role: args.role,
      content: args.content,
      channelMessageId: args.channelMessageId,
    });
    await ctx.db.patch(args.conversationId, {
      lastMessageAt: now,
      lastMessagePreview: args.content.slice(0, 140),
      unreadForOwner: 0,
    });
    return messageId;
  },
});

/** Context for sending a stored message (bot answer or owner reply) to Instagram. */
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
    const channel = channels.find((row) => row.kind === "instagram");
    return {
      content: message.content,
      workspaceId: conversation.workspaceId,
      to: conversation.externalId ?? null,
      lastCustomerMessageAt: conversation.lastCustomerMessageAt ?? null,
      channel: channel
        ? {
            id: channel._id,
            accountId: channel.externalAccountId,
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
      scope: "instagram.send",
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

/** Queue delivery of a bot answer for Instagram conversations. No-op for other channels. */
export const queueReply = internalMutation({
  args: {
    conversationId: v.id("conversations"),
    messageId: v.id("messages"),
  },
  handler: async (ctx, args) => {
    const conversation = await ctx.db.get(args.conversationId);
    if (!conversation || conversation.channel !== "instagram" || conversation.status === "resolved") {
      return;
    }
    if (process.env.VITEST === "true") return;
    await ctx.scheduler.runAfter(0, internal.channels.instagramInternal.deliverMessage, {
      conversationId: args.conversationId,
      messageId: args.messageId,
    });
  },
});

/** Internal action: send a stored bot answer or owner reply to Instagram inside the 24-hour window. */
export const deliverMessage = internalAction({
  args: { conversationId: v.id("conversations"), messageId: v.id("messages") },
  handler: async (ctx, args): Promise<{ sent: boolean; error?: string }> => {
    const context: {
      content: string;
      workspaceId: Id<"workspaces">;
      to: string | null;
      lastCustomerMessageAt: number | null;
      channel: { id: Id<"channels">; accountId: string; connected: boolean; error: string | null } | null;
      secret: { ciphertext: string; iv: string } | null;
    } | null = await ctx.runQuery(internal.channels.instagramInternal.getDeliveryContext, args);
    if (!context) return { sent: false };

    const fail = async (message: string, setChannelError = false) => {
      await ctx.runMutation(internal.channels.instagramInternal.recordDeliveryFailure, {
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
          ? `Instagram is not connected: ${context.channel.error}`
          : "Instagram is not connected. Connect it on the Channels screen.",
      );
    }
    if (!context.to) return await fail("This conversation has no Instagram account to reply to.");
    if (!context.secret) {
      return await fail("Instagram is not connected yet. Connect it on the Channels screen.");
    }
    if (!isWithinServiceWindow(context.lastCustomerMessageAt)) {
      return await fail(INSTAGRAM_WINDOW_CLOSED_MESSAGE);
    }

    let accessToken: string;
    try {
      accessToken = await decrypt(context.secret);
    } catch {
      return await fail(
        "Instagram is not configured: set ENCRYPTION_KEY in the Convex deployment environment.",
      );
    }

    try {
      const result = await sendInstagramMessage({
        accountId: context.channel.accountId,
        accessToken,
        to: context.to,
        text: context.content,
      });
      await ctx.runMutation(internal.channels.instagramInternal.markDelivered, {
        conversationId: args.conversationId,
        messageId: args.messageId,
        channelMessageId: result.messageId,
      });
      return { sent: true };
    } catch (error) {
      const message =
        error instanceof Error ? error.message : "Instagram could not send the message.";
      const tokenRejected = message.startsWith("Instagram rejected the access token");
      return await fail(message, tokenRejected);
    }
  },
});
