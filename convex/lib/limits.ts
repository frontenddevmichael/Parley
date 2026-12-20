import type { MutationCtx, QueryCtx } from "../_generated/server";
import type { Id } from "../_generated/dataModel";
import { periodKey } from "./format";

export type LimitMetric = "conversations" | "pagesCrawled" | "bots" | "members";

export type LimitCheck = {
  metric: LimitMetric;
  allowed: boolean;
  used: number;
  limit: number;
  message: string | null;
};

type PlanLimits = {
  conversations?: number;
  pages?: number;
  bots?: number;
  members?: number;
};

const DEFAULTS: Record<LimitMetric, number> = {
  conversations: 50,
  pagesCrawled: 25,
  bots: 1,
  members: 2,
};

export function limitFor(plan: { limits?: PlanLimits } | null | undefined, metric: LimitMetric): number {
  const limits = plan?.limits;
  if (!limits) return DEFAULTS[metric];
  if (metric === "conversations") return limits.conversations ?? DEFAULTS.conversations;
  if (metric === "pagesCrawled") return limits.pages ?? DEFAULTS.pagesCrawled;
  if (metric === "bots") return limits.bots ?? DEFAULTS.bots;
  return limits.members ?? DEFAULTS.members;
}

export function limitMessage(metric: LimitMetric, limit: number): string {
  if (metric === "conversations") {
    return `Your plan includes ${limit} conversations each month. Upgrade in Billing to keep answering.`;
  }
  if (metric === "pagesCrawled") {
    return `Your plan includes ${limit} crawled pages each month. Upgrade in Billing to add more.`;
  }
  if (metric === "bots") {
    return `Your plan includes ${limit} ${limit === 1 ? "bot" : "bots"}. Upgrade in Billing to add more.`;
  }
  return `Your plan includes ${limit} team ${limit === 1 ? "member" : "members"}. Upgrade in Billing to add more.`;
}

/** Check one plan limit against live workspace counts or the current month's usage. */
export async function checkLimit(
  ctx: QueryCtx | MutationCtx,
  workspaceId: Id<"workspaces">,
  metric: LimitMetric,
): Promise<LimitCheck> {
  const workspace = await ctx.db.get(workspaceId);
  if (!workspace) {
    return { metric, allowed: false, used: 0, limit: 0, message: "Workspace not found." };
  }
  const plan = await ctx.db
    .query("plans")
    .withIndex("by_key", (q) => q.eq("key", workspace.plan))
    .unique();
  const limit = limitFor(plan, metric);
  let used = 0;
  if (metric === "conversations" || metric === "pagesCrawled") {
    const period = periodKey(Date.now(), workspace.timezone);
    const usage = await ctx.db
      .query("usage")
      .withIndex("by_workspace_period", (q) => q.eq("workspaceId", workspaceId).eq("period", period))
      .unique();
    used =
      metric === "conversations" ? (usage?.conversations ?? 0) : (usage?.pagesCrawled ?? 0);
  } else if (metric === "bots") {
    const bots = await ctx.db
      .query("bots")
      .withIndex("by_workspace", (q) => q.eq("workspaceId", workspaceId))
      .collect();
    used = bots.length;
  } else {
    const members = await ctx.db
      .query("memberships")
      .withIndex("by_workspace", (q) => q.eq("workspaceId", workspaceId))
      .collect();
    used = members.length;
  }
  const allowed = used < limit;
  return {
    metric,
    allowed,
    used,
    limit,
    message: allowed ? null : limitMessage(metric, limit),
  };
}
