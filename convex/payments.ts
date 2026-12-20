import { v } from "convex/values";
import { getAuthUserId } from "@convex-dev/auth/server";
import { action, query } from "./_generated/server";
import { internal } from "./_generated/api";
import { requireBotAccess, requireMember } from "./lib/authz";
import { decrypt, encrypt } from "./lib/crypto";
import { initializePaystackTransaction, verifyPaystackKey } from "./lib/paystack";

const PAYSTACK_OWNER_REF = "paystack";

export const settings = query({
  args: { workspaceId: v.id("workspaces") },
  handler: async (ctx, args) => {
    const { role } = await requireMember(ctx, args.workspaceId, "viewer");
    const secret = await ctx.db
      .query("channelSecrets")
      .withIndex("by_owner", (q) =>
        q.eq("workspaceId", args.workspaceId).eq("ownerRef", PAYSTACK_OWNER_REF),
      )
      .first();
    return { configured: Boolean(secret), role };
  },
});

export const saveKey = action({
  args: { workspaceId: v.id("workspaces"), key: v.string() },
  handler: async (ctx, args): Promise<{ configured: boolean }> => {
    const userId = await getAuthUserId(ctx);
    if (!userId) throw new Error("Sign in to continue.");
    const key = args.key.trim();
    if (!/^sk_(test|live)_[A-Za-z0-9]+$/.test(key) || key.length < 20) {
      throw new Error("Paste your Paystack secret key. It starts with sk_test_ or sk_live_.");
    }
    await ctx.runQuery(internal.paymentsInternal.prepareSaveKey, {
      workspaceId: args.workspaceId,
      userId,
    });
    await verifyPaystackKey(key);
    const encrypted = await encrypt(key);
    return await ctx.runMutation(internal.paymentsInternal.storeKey, {
      workspaceId: args.workspaceId,
      userId,
      ciphertext: encrypted.ciphertext,
      iv: encrypted.iv,
    });
  },
});

export const list = query({
  args: { workspaceId: v.id("workspaces") },
  handler: async (ctx, args) => {
    const { role } = await requireMember(ctx, args.workspaceId, "viewer");
    const rows = await ctx.db
      .query("paymentLinks")
      .withIndex("by_workspace", (q) => q.eq("workspaceId", args.workspaceId))
      .order("desc")
      .take(80);
    const items = [];
    for (const row of rows) {
      const conversation = await ctx.db.get(row.conversationId);
      const product = row.productId ? await ctx.db.get(row.productId) : null;
      items.push({
        _id: row._id,
        conversationId: row.conversationId,
        customer: conversation?.visitor.name ?? conversation?.visitor.label ?? "Customer",
        productName: product?.name ?? null,
        amountKobo: row.amountKobo,
        status: row.status,
        url: row.url,
        createdAt: row._creationTime,
        paidAt: row.paidAt ?? null,
      });
    }
    return { role, items };
  },
});

export const listByConversation = query({
  args: { conversationId: v.id("conversations") },
  handler: async (ctx, args) => {
    const conversation = await ctx.db.get(args.conversationId);
    if (!conversation) return { links: [] };
    await requireBotAccess(ctx, conversation.botId, "viewer");
    const rows = await ctx.db
      .query("paymentLinks")
      .withIndex("by_workspace", (q) => q.eq("workspaceId", conversation.workspaceId))
      .order("desc")
      .take(80);
    const links = [];
    for (const row of rows) {
      if (row.conversationId !== conversation._id) continue;
      const product = row.productId ? await ctx.db.get(row.productId) : null;
      links.push({
        _id: row._id,
        productName: product?.name ?? null,
        amountKobo: row.amountKobo,
        status: row.status,
        url: row.url,
        createdAt: row._creationTime,
      });
    }
    return { links };
  },
});

export const createLink = action({
  args: {
    conversationId: v.id("conversations"),
    productId: v.optional(v.id("products")),
    amountKobo: v.optional(v.number()),
  },
  handler: async (
    ctx,
    args,
  ): Promise<{ linkId: string; url: string; reference: string }> => {
    const userId = await getAuthUserId(ctx);
    if (!userId) throw new Error("Sign in to continue.");
    const prepared: {
      conversationId: string;
      botId: string;
      workspaceId: string;
      email: string;
      productPriceKobo: number | null;
      secret: { ciphertext: string; iv: string };
    } = await ctx.runQuery(internal.paymentsInternal.prepareCreateLink, {
      conversationId: args.conversationId,
      userId,
      ...(args.productId ? { productId: args.productId } : {}),
    });
    const amountKobo = args.amountKobo ?? prepared.productPriceKobo;
    if (amountKobo === null || amountKobo === undefined) {
      throw new Error("Choose a product or enter an amount.");
    }
    if (!Number.isInteger(amountKobo) || amountKobo < 100) {
      throw new Error("Enter an amount of at least ₦1.");
    }
    if (amountKobo > 100_000_000_000) throw new Error("That amount is too large.");

    let secretKey: string;
    try {
      secretKey = await decrypt(prepared.secret);
    } catch {
      throw new Error("Payments are not configured: set ENCRYPTION_KEY in the Convex deployment environment.");
    }
    const reference = `parley_${Date.now().toString(36)}_${crypto.randomUUID().slice(0, 8)}`;
    const result = await initializePaystackTransaction({
      secretKey,
      email: prepared.email,
      amountKobo,
      reference,
      metadata: { conversationId: prepared.conversationId, botId: prepared.botId },
    });
    return await ctx.runMutation(internal.paymentsInternal.recordLink, {
      conversationId: args.conversationId,
      botId: prepared.botId as never,
      workspaceId: prepared.workspaceId as never,
      ...(args.productId ? { productId: args.productId } : {}),
      amountKobo,
      reference: result.reference,
      url: result.authorizationUrl,
    });
  },
});
