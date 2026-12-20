import { v } from "convex/values";
import { internalMutation, internalQuery } from "./_generated/server";
import type { MutationCtx } from "./_generated/server";
import type { Id } from "./_generated/dataModel";
import { requireMemberForUser } from "./lib/authz";

const subscriptionEventValidator = v.union(
  v.literal("charge.success"),
  v.literal("subscription.create"),
  v.literal("invoice.payment_failed"),
  v.literal("subscription.disable"),
);

export const prepareCheckout = internalQuery({
  args: {
    workspaceId: v.id("workspaces"),
    userId: v.id("users"),
    planKey: v.string(),
  },
  handler: async (ctx, args) => {
    const { workspace } = await requireMemberForUser(
      ctx,
      args.workspaceId,
      args.userId,
      "admin",
    );
    const plan = await ctx.db
      .query("plans")
      .withIndex("by_key", (q) => q.eq("key", args.planKey))
      .unique();
    if (!plan) throw new Error("Plan not found.");
    if (plan.priceKobo <= 0) throw new Error("Choose a paid plan to upgrade.");
    if (!plan.paystackPlanCode) {
      throw new Error("This plan is not ready for checkout yet. Ask an admin to set the Paystack plan code.");
    }
    const user = await ctx.db.get(args.userId);
    const email = user?.email?.trim();
    if (!email) throw new Error("Add an email address to your account before checkout.");
    return {
      workspaceId: workspace._id,
      planKey: plan.key,
      planCode: plan.paystackPlanCode,
      priceKobo: plan.priceKobo,
      email,
    };
  },
});

export const applyWebhook = internalMutation({
  args: {
    event: subscriptionEventValidator,
    workspaceId: v.optional(v.string()),
    planKey: v.optional(v.string()),
    planCode: v.optional(v.string()),
    subscriptionCode: v.optional(v.string()),
    customerCode: v.optional(v.string()),
    renewsAt: v.optional(v.number()),
  },
  handler: async (ctx, args): Promise<{ updated: boolean; planKey: string | null; status: string | null }> => {
    const workspaceId = args.workspaceId ? ctx.db.normalizeId("workspaces", args.workspaceId) : null;

    let subscription = workspaceId
      ? await ctx.db
          .query("subscriptions")
          .withIndex("by_workspace", (q) => q.eq("workspaceId", workspaceId))
          .unique()
      : null;
    if (!subscription && args.subscriptionCode) {
      subscription = await ctx.db
        .query("subscriptions")
        .withIndex("by_paystack_subscription", (q) =>
          q.eq("paystackSubscriptionCode", args.subscriptionCode),
        )
        .unique();
    }
    const targetWorkspaceId = workspaceId ?? subscription?.workspaceId ?? null;

    if (args.event === "charge.success") {
      if (!targetWorkspaceId) return { updated: false, planKey: null, status: null };
      const workspace = await ctx.db.get(targetWorkspaceId);
      if (!workspace) return { updated: false, planKey: null, status: null };
      const resolvedPlanKey =
        (await resolvePlanKey(ctx, args.planKey, args.planCode)) ??
        subscription?.planKey ??
        workspace.plan;
      const existing = subscription;
      const next = {
        planKey: resolvedPlanKey,
        status: "active" as const,
        ...(args.subscriptionCode ? { paystackSubscriptionCode: args.subscriptionCode } : {}),
        ...(args.customerCode ? { paystackCustomerCode: args.customerCode } : {}),
        ...(args.renewsAt ? { renewsAt: args.renewsAt } : {}),
      };
      if (existing) {
        const unchanged =
          existing.planKey === next.planKey &&
          existing.status === next.status &&
          (next.paystackSubscriptionCode === undefined ||
            existing.paystackSubscriptionCode === next.paystackSubscriptionCode) &&
          (next.paystackCustomerCode === undefined ||
            existing.paystackCustomerCode === next.paystackCustomerCode);
        if (unchanged) return { updated: false, planKey: existing.planKey, status: existing.status };
        await ctx.db.patch(existing._id, next);
      } else {
        await ctx.db.insert("subscriptions", { workspaceId: targetWorkspaceId, ...next });
      }
      await syncWorkspacePlan(ctx, targetWorkspaceId);
      return { updated: true, planKey: resolvedPlanKey, status: "active" };
    }

    if (!subscription) return { updated: false, planKey: null, status: null };
    const wsId = subscription.workspaceId;

    if (args.event === "subscription.create") {
      if (subscription.status === "active" && (!args.renewsAt || subscription.renewsAt === args.renewsAt)) {
        return { updated: false, planKey: subscription.planKey, status: subscription.status };
      }
      await ctx.db.patch(subscription._id, {
        status: "active",
        ...(args.renewsAt ? { renewsAt: args.renewsAt } : {}),
        ...(args.customerCode ? { paystackCustomerCode: args.customerCode } : {}),
      });
      await syncWorkspacePlan(ctx, wsId);
      return { updated: true, planKey: subscription.planKey, status: "active" };
    }

    if (args.event === "invoice.payment_failed") {
      if (subscription.status === "past_due") {
        return { updated: false, planKey: subscription.planKey, status: subscription.status };
      }
      await ctx.db.patch(subscription._id, { status: "past_due" });
      await ctx.db.insert("activity", {
        workspaceId: wsId,
        actor: "system",
        action: "billing.payment_failed",
        targetType: "subscription",
        targetId: wsId,
        summary: "Subscription payment failed",
      });
      return { updated: true, planKey: subscription.planKey, status: "past_due" };
    }

    // subscription.disable
    if (subscription.status === "cancelled") {
      return { updated: false, planKey: subscription.planKey, status: subscription.status };
    }
    await ctx.db.patch(subscription._id, { status: "cancelled" });
    await syncWorkspacePlan(ctx, wsId);
    return { updated: true, planKey: subscription.planKey, status: "cancelled" };
  },
});

export const enforce = internalMutation({
  args: { workspaceId: v.id("workspaces") },
  handler: async (ctx, args): Promise<{ planKey: string; changed: boolean }> => {
    const workspace = await ctx.db.get(args.workspaceId);
    if (!workspace) throw new Error("Workspace not found.");
    const subscription = await ctx.db
      .query("subscriptions")
      .withIndex("by_workspace", (q) => q.eq("workspaceId", args.workspaceId))
      .unique();
    const planKey =
      subscription && (subscription.status === "active" || subscription.status === "past_due")
        ? subscription.planKey
        : "free";
    if (workspace.plan === planKey) return { planKey, changed: false };
    await ctx.db.patch(args.workspaceId, { plan: planKey });
    await ctx.db.insert("activity", {
      workspaceId: args.workspaceId,
      actor: "system",
      action: "billing.plan_changed",
      targetType: "workspace",
      targetId: args.workspaceId,
      summary: `Plan changed to ${planKey}`,
    });
    return { planKey, changed: true };
  },
});

async function resolvePlanKey(
  ctx: MutationCtx,
  planKey: string | undefined,
  planCode: string | undefined,
): Promise<string | null> {
  if (planKey) {
    const plan = await ctx.db
      .query("plans")
      .withIndex("by_key", (q) => q.eq("key", planKey))
      .unique();
    if (plan) return plan.key;
  }
  if (planCode) {
    const plans = await ctx.db.query("plans").collect();
    const match = plans.find((plan) => plan.paystackPlanCode === planCode);
    if (match) return match.key;
  }
  return null;
}

/** Keep workspaces.plan in step with the subscription status. Returns true when the plan changed. */
async function syncWorkspacePlan(
  ctx: MutationCtx,
  workspaceId: Id<"workspaces">,
): Promise<boolean> {
  const workspace = await ctx.db.get(workspaceId);
  if (!workspace) return false;
  const subscription = await ctx.db
    .query("subscriptions")
    .withIndex("by_workspace", (q) => q.eq("workspaceId", workspaceId))
    .unique();
  const planKey =
    subscription && (subscription.status === "active" || subscription.status === "past_due")
      ? subscription.planKey
      : "free";
  if (workspace.plan === planKey) return false;
  await ctx.db.patch(workspaceId, { plan: planKey });
  await ctx.db.insert("activity", {
    workspaceId,
    actor: "system",
    action: "billing.plan_changed",
    targetType: "workspace",
    targetId: workspaceId,
    summary: `Plan changed to ${planKey}`,
  });
  return true;
}
