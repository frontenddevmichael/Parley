import { v } from "convex/values";
import { internalMutation, internalQuery } from "./_generated/server";
import { internal } from "./_generated/api";
import { requireBotAccessForUser, requireMemberForUser } from "./lib/authz";
import { formatNaira } from "./lib/format";

export const PAYSTACK_OWNER_REF = "paystack";

export const prepareSaveKey = internalQuery({
  args: { workspaceId: v.id("workspaces"), userId: v.id("users") },
  handler: async (ctx, args) => {
    const { workspace } = await requireMemberForUser(ctx, args.workspaceId, args.userId, "editor");
    return { workspaceId: workspace._id };
  },
});

export const storeKey = internalMutation({
  args: {
    workspaceId: v.id("workspaces"),
    userId: v.id("users"),
    ciphertext: v.string(),
    iv: v.string(),
  },
  handler: async (ctx, args) => {
    const existing = await ctx.db
      .query("channelSecrets")
      .withIndex("by_owner", (q) =>
        q.eq("workspaceId", args.workspaceId).eq("ownerRef", PAYSTACK_OWNER_REF),
      )
      .first();
    if (existing) {
      await ctx.db.patch(existing._id, { ciphertext: args.ciphertext, iv: args.iv });
    } else {
      await ctx.db.insert("channelSecrets", {
        workspaceId: args.workspaceId,
        ownerRef: PAYSTACK_OWNER_REF,
        ciphertext: args.ciphertext,
        iv: args.iv,
      });
    }
    await ctx.db.insert("activity", {
      workspaceId: args.workspaceId,
      actor: "owner",
      actorUserId: args.userId,
      action: "payments.connected",
      targetType: "payment",
      targetId: PAYSTACK_OWNER_REF,
      summary: "Connected Paystack",
    });
    return { configured: true };
  },
});

export const prepareCreateLink = internalQuery({
  args: {
    conversationId: v.id("conversations"),
    userId: v.id("users"),
    productId: v.optional(v.id("products")),
  },
  handler: async (ctx, args) => {
    const conversation = await ctx.db.get(args.conversationId);
    if (!conversation) throw new Error("Conversation not found.");
    const { bot } = await requireBotAccessForUser(ctx, conversation.botId, args.userId, "editor");
    const secret = await ctx.db
      .query("channelSecrets")
      .withIndex("by_owner", (q) =>
        q.eq("workspaceId", bot.workspaceId).eq("ownerRef", PAYSTACK_OWNER_REF),
      )
      .first();
    if (!secret) {
      throw new Error("Paystack is not connected. Add your secret key in Payments.");
    }
    let productPriceKobo: number | null = null;
    if (args.productId) {
      const product = await ctx.db.get(args.productId);
      if (!product || product.botId !== bot._id) throw new Error("Product not found.");
      productPriceKobo = product.priceKobo;
    }
    const email =
      conversation.visitor.email?.trim() || `${conversation._id}@pay.parley.invalid`;
    return {
      conversationId: conversation._id,
      botId: bot._id,
      workspaceId: bot.workspaceId,
      email,
      productPriceKobo,
      secret: { ciphertext: secret.ciphertext, iv: secret.iv },
    };
  },
});

export const recordLink = internalMutation({
  args: {
    conversationId: v.id("conversations"),
    botId: v.id("bots"),
    workspaceId: v.id("workspaces"),
    productId: v.optional(v.id("products")),
    amountKobo: v.number(),
    reference: v.string(),
    url: v.string(),
  },
  handler: async (ctx, args) => {
    const linkId = await ctx.db.insert("paymentLinks", {
      botId: args.botId,
      workspaceId: args.workspaceId,
      conversationId: args.conversationId,
      ...(args.productId ? { productId: args.productId } : {}),
      amountKobo: args.amountKobo,
      reference: args.reference,
      url: args.url,
      status: "pending",
    });
    const content = `Pay here: ${args.url}`;
    const messageId = await ctx.db.insert("messages", {
      conversationId: args.conversationId,
      botId: args.botId,
      role: "owner",
      content,
    });
    const now = Date.now();
    await ctx.db.patch(args.conversationId, {
      lastMessageAt: now,
      lastMessagePreview: content.slice(0, 140),
      unreadForOwner: 0,
    });
    if (process.env.VITEST !== "true") {
      const conversation = await ctx.db.get(args.conversationId);
      if (conversation?.channel === "whatsapp" && conversation.status !== "resolved") {
        try {
          await ctx.scheduler.runAfter(0, internal.channels.whatsappInternal.deliverMessage, {
            conversationId: args.conversationId,
            messageId,
          });
        } catch {
          // The link stays in the transcript even if delivery cannot be scheduled.
        }
      }
    }
    await ctx.db.insert("activity", {
      workspaceId: args.workspaceId,
      botId: args.botId,
      actor: "owner",
      action: "payment.link_created",
      targetType: "paymentLink",
      targetId: linkId,
      summary: `Created a payment link for ${formatNaira(args.amountKobo)}`,
    });
    return { linkId, url: args.url, reference: args.reference };
  },
});

/** Look up the workspace secret for an owner-link webhook routed by metadata.botId. */
export const webhookContext = internalQuery({
  args: { botId: v.string() },
  handler: async (ctx, args) => {
    const botId = ctx.db.normalizeId("bots", args.botId);
    if (!botId) return null;
    const bot = await ctx.db.get(botId);
    if (!bot) return null;
    const secret = await ctx.db
      .query("channelSecrets")
      .withIndex("by_owner", (q) =>
        q.eq("workspaceId", bot.workspaceId).eq("ownerRef", PAYSTACK_OWNER_REF),
      )
      .first();
    if (!secret) return { workspaceId: bot.workspaceId, secret: null };
    return {
      workspaceId: bot.workspaceId,
      secret: { ciphertext: secret.ciphertext, iv: secret.iv },
    };
  },
});

export const applyWebhook = internalMutation({
  args: {
    event: v.string(),
    reference: v.string(),
    amountKobo: v.optional(v.number()),
  },
  handler: async (ctx, args) => {
    const link = await ctx.db
      .query("paymentLinks")
      .withIndex("by_reference", (q) => q.eq("reference", args.reference))
      .first();
    if (!link) return { updated: false, status: null };

    if (args.event === "charge.success") {
      if (link.status === "paid") return { updated: false, status: "paid" };
      const paidAt = Date.now();
      const amount = args.amountKobo ?? link.amountKobo;
      await ctx.db.patch(link._id, { status: "paid", paidAt });
      await ctx.db.insert("messages", {
        conversationId: link.conversationId,
        botId: link.botId,
        role: "system",
        content: `Payment received: ${formatNaira(amount)}.`,
      });
      await ctx.db.insert("activity", {
        workspaceId: link.workspaceId,
        botId: link.botId,
        actor: "system",
        action: "payment.paid",
        targetType: "paymentLink",
        targetId: link._id,
        summary: `Payment received: ${formatNaira(amount)}`,
      });
      return { updated: true, status: "paid" };
    }

    if (args.event === "charge.failed" || args.event === "transaction.expired") {
      if (link.status === "paid") return { updated: false, status: "paid" };
      const status = args.event === "charge.failed" ? "failed" : "expired";
      await ctx.db.patch(link._id, { status });
      return { updated: true, status };
    }

    return { updated: false, status: link.status };
  },
});
