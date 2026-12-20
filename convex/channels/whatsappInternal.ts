import { v } from "convex/values";
import { internalMutation } from "../_generated/server";
import { internal } from "../_generated/api";
import type { Id } from "../_generated/dataModel";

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
  },
  handler: async (
    ctx,
    args,
  ): Promise<{
    status: "answer" | "paused" | "duplicate" | "no_channel";
    conversationId?: Id<"conversations">;
  }> => {
    const text = args.text.trim().slice(0, 4096);
    if (!text) {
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
        lastMessagePreview: preview,
        unreadForOwner: conversation.unreadForOwner + 1,
      });
      return { status: "paused", conversationId: conversation._id };
    }

    await ctx.db.patch(conversation._id, {
      status: "open",
      resolvedByBot: false,
      lastMessageAt: now,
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
