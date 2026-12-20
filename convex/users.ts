import { v } from "convex/values";
import { internalMutation, mutation, query } from "./_generated/server";
import { requireUser } from "./lib/authz";
import { periodKey } from "./lib/format";
import { normalizeOwnerPhone } from "./lib/whatsapp";

/**
 * Create the profile, first workspace, owner membership, and free subscription
 * for a signed-in user. Idempotent.
 */
export const bootstrap = internalMutation({
  args: { userId: v.id("users") },
  handler: async (ctx, args) => {
    const existing = await ctx.db
      .query("userProfiles")
      .withIndex("by_user", (q) => q.eq("userId", args.userId))
      .unique();
    if (existing) return existing.defaultWorkspaceId ?? null;

    const now = Date.now();
    const workspaceId = await ctx.db.insert("workspaces", {
      name: "My workspace",
      kind: "business",
      plan: "free",
      timezone: "Africa/Lagos",
      setup: { sourcesAdded: false, reviewed: false, tested: false, installed: false },
    });
    await ctx.db.insert("memberships", {
      workspaceId,
      userId: args.userId,
      role: "owner",
    });
    await ctx.db.insert("subscriptions", {
      workspaceId,
      planKey: "free",
      status: "free",
    });
    await ctx.db.insert("userProfiles", {
      userId: args.userId,
      defaultWorkspaceId: workspaceId,
      theme: "system",
      notify: { email: true, whatsapp: false, inApp: true },
    });
    await ctx.db.insert("usage", {
      workspaceId,
      period: periodKey(now, "Africa/Lagos"),
      conversations: 0,
      pagesCrawled: 0,
      tokensIn: 0,
      tokensOut: 0,
    });
    return workspaceId;
  },
});

export const authProviders = query({
  args: {},
  handler: async () => {
    return {
      google: Boolean(process.env.AUTH_GOOGLE_ID && process.env.AUTH_GOOGLE_SECRET),
      resend: Boolean(process.env.AUTH_RESEND_KEY),
      testLogin:
        process.env.ALLOW_TEST_LOGIN === "true" &&
        (process.env.CONVEX_DEPLOYMENT ?? "").startsWith("dev:"),
    };
  },
});

export const me = query({
  args: {},
  handler: async (ctx) => {
    const userId = await requireUser(ctx);
    const user = await ctx.db.get(userId);
    const profile = await ctx.db
      .query("userProfiles")
      .withIndex("by_user", (q) => q.eq("userId", userId))
      .unique();
    return {
      userId,
      name: user?.name ?? null,
      email: user?.email ?? null,
      image: user?.image ?? null,
      theme: profile?.theme ?? "system",
      whatsappNumber: profile?.whatsappNumber ?? null,
      notify: profile?.notify ?? { email: true, whatsapp: false, inApp: true },
    };
  },
});

export const updateNotify = mutation({
  args: {
    whatsappNumber: v.optional(v.string()),
    email: v.optional(v.boolean()),
    whatsapp: v.optional(v.boolean()),
    inApp: v.optional(v.boolean()),
  },
  handler: async (ctx, args) => {
    const userId = await requireUser(ctx);
    let nextNumber: string | null | undefined;
    if (args.whatsappNumber !== undefined) {
      const raw = args.whatsappNumber.trim();
      if (!raw) {
        nextNumber = null;
      } else {
        const normalized = normalizeOwnerPhone(raw);
        if (!normalized) {
          throw new Error("Enter a phone number with country code, like +234 801 234 5678.");
        }
        nextNumber = `+${normalized}`;
      }
    }
    const profile = await ctx.db
      .query("userProfiles")
      .withIndex("by_user", (q) => q.eq("userId", userId))
      .unique();
    const current = profile?.notify ?? { email: true, whatsapp: false, inApp: true };
    const notify = {
      email: args.email ?? current.email,
      whatsapp: args.whatsapp ?? current.whatsapp,
      inApp: args.inApp ?? current.inApp,
    };
    const resolvedNumber =
      nextNumber === undefined ? profile?.whatsappNumber ?? null : nextNumber;
    if (notify.whatsapp && !resolvedNumber) {
      throw new Error("Add a WhatsApp number before you turn on WhatsApp alerts.");
    }
    if (!profile) {
      await ctx.db.insert("userProfiles", {
        userId,
        ...(resolvedNumber ? { whatsappNumber: resolvedNumber } : {}),
        notify,
      });
    } else {
      await ctx.db.patch(profile._id, {
        notify,
        ...(nextNumber !== undefined ? { whatsappNumber: nextNumber ?? undefined } : {}),
      });
    }
    return { whatsappNumber: resolvedNumber, notify };
  },
});

export const setTheme = mutation({
  args: {
    theme: v.union(v.literal("system"), v.literal("light"), v.literal("dark")),
  },
  handler: async (ctx, args) => {
    const userId = await requireUser(ctx);
    const profile = await ctx.db
      .query("userProfiles")
      .withIndex("by_user", (q) => q.eq("userId", userId))
      .unique();
    if (!profile) {
      await ctx.db.insert("userProfiles", { userId, theme: args.theme });
      return;
    }
    await ctx.db.patch(profile._id, { theme: args.theme });
  },
});
