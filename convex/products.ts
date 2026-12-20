import { v } from "convex/values";
import { mutation, query } from "./_generated/server";
import type { MutationCtx } from "./_generated/server";
import { internal } from "./_generated/api";
import type { Id } from "./_generated/dataModel";
import { requireBotAccess } from "./lib/authz";
import { formatNaira } from "./lib/format";

function productStatement(
  name: string,
  priceKobo: number,
  available: boolean,
  description?: string,
): string {
  const head = available ? `${name} costs ${formatNaira(priceKobo)}.` : `${name} is currently unavailable.`;
  const desc = description?.trim();
  return (desc ? `${head} ${desc}` : head).slice(0, 500);
}

async function scheduleEmbedding(ctx: MutationCtx, factId: Id<"facts">) {
  if (process.env.VITEST === "true") return;
  try {
    await ctx.scheduler.runAfter(0, internal.factEmbed.embedFact, { factId });
  } catch {
    // Embedding fills in when the provider is reachable; retrieval still uses text search until then.
  }
}

function normalizeDescription(value: string | undefined): string | undefined {
  const text = value?.trim();
  if (!text) return undefined;
  if (text.length > 1000) throw new Error("Keep the description under 1000 characters.");
  return text;
}

export const list = query({
  args: { botId: v.id("bots") },
  handler: async (ctx, args) => {
    const { membership } = await requireBotAccess(ctx, args.botId, "viewer");
    const rows = await ctx.db
      .query("products")
      .withIndex("by_bot", (q) => q.eq("botId", args.botId))
      .collect();
    const products = [];
    for (const row of rows.sort((a, b) => a.name.localeCompare(b.name))) {
      let imageUrl: string | null = null;
      if (row.imageStorageId) imageUrl = await ctx.storage.getUrl(row.imageStorageId);
      products.push({
        _id: row._id,
        name: row.name,
        description: row.description ?? null,
        priceKobo: row.priceKobo,
        available: row.available,
        imageStorageId: row.imageStorageId ?? null,
        imageUrl,
        factId: row.factId ?? null,
      });
    }
    return { role: membership.role, products };
  },
});

export const generateImageUploadUrl = mutation({
  args: { botId: v.id("bots") },
  handler: async (ctx, args) => {
    await requireBotAccess(ctx, args.botId, "editor");
    return await ctx.storage.generateUploadUrl();
  },
});

export const upsert = mutation({
  args: {
    botId: v.id("bots"),
    productId: v.optional(v.id("products")),
    name: v.string(),
    priceKobo: v.number(),
    available: v.boolean(),
    description: v.optional(v.string()),
    imageStorageId: v.optional(v.union(v.id("_storage"), v.null())),
  },
  handler: async (ctx, args) => {
    const { bot, membership } = await requireBotAccess(ctx, args.botId, "editor");
    const name = args.name.trim();
    if (!name) throw new Error("Add a product name.");
    if (name.length > 120) throw new Error("Keep the product name under 120 characters.");
    if (!Number.isInteger(args.priceKobo) || args.priceKobo < 0) {
      throw new Error("Enter a price in kobo as a whole number.");
    }
    if (args.priceKobo > 100_000_000_000) throw new Error("That price is too large.");
    const description = normalizeDescription(args.description);
    const statement = productStatement(name, args.priceKobo, args.available, description);

    let productId = args.productId;
    let existingFactId: Id<"facts"> | undefined;

    if (productId) {
      const product = await ctx.db.get(productId);
      if (!product || product.botId !== bot._id) throw new Error("Product not found.");
      existingFactId = product.factId;
      await ctx.db.patch(product._id, {
        name,
        priceKobo: args.priceKobo,
        available: args.available,
        description,
        ...(args.imageStorageId === null
          ? { imageStorageId: undefined }
          : args.imageStorageId !== undefined
            ? { imageStorageId: args.imageStorageId }
            : {}),
      });
    } else {
      productId = await ctx.db.insert("products", {
        botId: bot._id,
        workspaceId: bot.workspaceId,
        name,
        description,
        priceKobo: args.priceKobo,
        available: args.available,
        ...(args.imageStorageId ? { imageStorageId: args.imageStorageId } : {}),
      });
    }

    const existingFact = existingFactId ? await ctx.db.get(existingFactId) : null;
    if (existingFact) {
      await ctx.db.patch(existingFact._id, {
        statement,
        status: "confirmed",
        category: "products",
        confidence: 1,
        embedding: undefined,
      });
      await scheduleEmbedding(ctx, existingFact._id);
    } else {
      const factId = await ctx.db.insert("facts", {
        botId: bot._id,
        workspaceId: bot.workspaceId,
        category: "products",
        statement,
        origin: "manual",
        status: "confirmed",
        confidence: 1,
        confirmedBy: membership.userId,
        confirmedAt: Date.now(),
      });
      await ctx.db.patch(productId, { factId });
      await scheduleEmbedding(ctx, factId);
    }

    await ctx.db.insert("activity", {
      workspaceId: bot.workspaceId,
      botId: bot._id,
      actor: "owner",
      actorUserId: membership.userId,
      action: args.productId ? "product.updated" : "product.created",
      targetType: "product",
      targetId: productId,
      summary: args.productId ? `Updated product: ${name}` : `Added product: ${name}`,
      after: { statement },
    });
    return { productId };
  },
});

export const remove = mutation({
  args: { productId: v.id("products") },
  handler: async (ctx, args) => {
    const product = await ctx.db.get(args.productId);
    if (!product) throw new Error("Product not found.");
    const { membership } = await requireBotAccess(ctx, product.botId, "editor");
    await ctx.db.delete(product._id);
    if (product.factId) {
      const fact = await ctx.db.get(product.factId);
      if (fact) await ctx.db.delete(fact._id);
    }
    await ctx.db.insert("activity", {
      workspaceId: product.workspaceId,
      botId: product.botId,
      actor: "owner",
      actorUserId: membership.userId,
      action: "product.removed",
      targetType: "product",
      targetId: product._id,
      summary: `Removed product: ${product.name}`,
    });
    return { removed: true };
  },
});
