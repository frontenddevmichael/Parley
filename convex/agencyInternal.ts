import type { QueryCtx, MutationCtx } from "./_generated/server";
import type { Doc, Id } from "./_generated/dataModel";
import { periodKey } from "./lib/format";

export type ClientHealth = {
  key: "setup" | "attention" | "healthy";
  label: string;
};

export type ClientSummary = {
  workspaceId: Id<"workspaces">;
  name: string;
  plan: string;
  bots: number;
  liveBots: number;
  conversationsThisMonth: number;
  openUnanswered: number;
  health: ClientHealth;
};

/**
 * Real-data summary for one client workspace. Used by the agency grid and the
 * public client report (T6.7). Health is derived from live setup only:
 * no live bot -> Needs setup; live bot plus open unanswered -> Needs attention;
 * otherwise -> Healthy.
 */
export async function summarizeClient(
  ctx: QueryCtx | MutationCtx,
  workspace: Doc<"workspaces">,
): Promise<ClientSummary> {
  const bots = await ctx.db
    .query("bots")
    .withIndex("by_workspace", (q) => q.eq("workspaceId", workspace._id))
    .take(100);
  const liveBots = bots.filter((bot) => bot.status === "live").length;
  const period = periodKey(Date.now(), workspace.timezone);
  const usage = await ctx.db
    .query("usage")
    .withIndex("by_workspace_period", (q) =>
      q.eq("workspaceId", workspace._id).eq("period", period),
    )
    .unique();
  const unanswered = await ctx.db
    .query("unansweredQuestions")
    .withIndex("by_workspace_status", (q) =>
      q.eq("workspaceId", workspace._id).eq("status", "open"),
    )
    .take(100);
  const openUnanswered = unanswered.length;
  const health: ClientHealth =
    bots.length === 0 || liveBots === 0
      ? { key: "setup", label: "Needs setup" }
      : openUnanswered > 0
        ? { key: "attention", label: "Needs attention" }
        : { key: "healthy", label: "Healthy" };
  return {
    workspaceId: workspace._id,
    name: workspace.name,
    plan: workspace.plan,
    bots: bots.length,
    liveBots,
    conversationsThisMonth: usage?.conversations ?? 0,
    openUnanswered,
    health,
  };
}
