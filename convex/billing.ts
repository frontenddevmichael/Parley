import { v } from "convex/values";
import { getAuthUserId } from "@convex-dev/auth/server";
import { action, query } from "./_generated/server";
import { internal } from "./_generated/api";
import { requireMember } from "./lib/authz";
import { periodKey } from "./lib/format";
import { initializePaystackSubscription } from "./lib/paystack";

export const current = query({
  args: { workspaceId: v.id("workspaces") },
  handler: async (ctx, args) => {
    const { workspace, role } = await requireMember(ctx, args.workspaceId, "viewer");
    const planRows = await ctx.db.query("plans").collect();
    planRows.sort((a, b) => a.priceKobo - b.priceKobo);
    const currentPlan = planRows.find((plan) => plan.key === workspace.plan) ?? null;
    const subscription = await ctx.db
      .query("subscriptions")
      .withIndex("by_workspace", (q) => q.eq("workspaceId", args.workspaceId))
      .unique();
    return {
      role,
      billingConfigured: Boolean(process.env.PAYSTACK_SECRET_KEY),
      plan: currentPlan
        ? {
            key: currentPlan.key,
            name: currentPlan.name,
            priceKobo: currentPlan.priceKobo,
            limits: currentPlan.limits,
          }
        : null,
      subscription: subscription
        ? {
            planKey: subscription.planKey,
            status: subscription.status,
            renewsAt: subscription.renewsAt ?? null,
          }
        : null,
      plans: planRows.map((plan) => ({
        key: plan.key,
        name: plan.name,
        priceKobo: plan.priceKobo,
        limits: plan.limits,
        checkoutReady: Boolean(plan.paystackPlanCode && plan.priceKobo > 0),
      })),
    };
  },
});

export const usage = query({
  args: { workspaceId: v.id("workspaces") },
  handler: async (ctx, args) => {
    const { workspace } = await requireMember(ctx, args.workspaceId, "viewer");
    const plan = await ctx.db
      .query("plans")
      .withIndex("by_key", (q) => q.eq("key", workspace.plan))
      .unique();
    const period = periodKey(Date.now(), workspace.timezone);
    const usage = await ctx.db
      .query("usage")
      .withIndex("by_workspace_period", (q) => q.eq("workspaceId", args.workspaceId).eq("period", period))
      .unique();
    const bots = await ctx.db
      .query("bots")
      .withIndex("by_workspace", (q) => q.eq("workspaceId", args.workspaceId))
      .collect();
    const members = await ctx.db
      .query("memberships")
      .withIndex("by_workspace", (q) => q.eq("workspaceId", args.workspaceId))
      .collect();
    return {
      period,
      conversations: usage?.conversations ?? 0,
      pagesCrawled: usage?.pagesCrawled ?? 0,
      tokensIn: usage?.tokensIn ?? 0,
      tokensOut: usage?.tokensOut ?? 0,
      bots: bots.length,
      members: members.length,
      planKey: workspace.plan,
      planName: plan?.name ?? workspace.plan,
      limits: plan?.limits ?? null,
    };
  },
});

export const startCheckout = action({
  args: { workspaceId: v.id("workspaces"), planKey: v.string() },
  handler: async (ctx, args): Promise<{ authorizationUrl: string; reference: string }> => {
    const userId = await getAuthUserId(ctx);
    if (!userId) throw new Error("Sign in to continue.");
    const prepared: {
      workspaceId: string;
      planKey: string;
      planCode: string;
      priceKobo: number;
      email: string;
    } = await ctx.runQuery(internal.billingInternal.prepareCheckout, {
      workspaceId: args.workspaceId,
      userId,
      planKey: args.planKey,
    });
    const secretKey = process.env.PAYSTACK_SECRET_KEY;
    if (!secretKey) {
      throw new Error("Billing is not configured: set PAYSTACK_SECRET_KEY in the Convex environment.");
    }
    const siteUrl = (process.env.SITE_URL ?? "").replace(/\/$/, "");
    const reference = `parley_sub_${Date.now().toString(36)}_${crypto.randomUUID().slice(0, 8)}`;
    const result = await initializePaystackSubscription({
      secretKey,
      email: prepared.email,
      amountKobo: prepared.priceKobo,
      planCode: prepared.planCode,
      reference,
      ...(siteUrl ? { callbackUrl: `${siteUrl}/app/billing` } : {}),
      metadata: { workspaceId: prepared.workspaceId, planKey: prepared.planKey },
    });
    return { authorizationUrl: result.authorizationUrl, reference: result.reference };
  },
});
