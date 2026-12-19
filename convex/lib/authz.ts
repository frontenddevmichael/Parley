import { ConvexError } from "convex/values";
import { getAuthUserId } from "@convex-dev/auth/server";
import type { Doc, Id } from "../_generated/dataModel";
import type { MutationCtx, QueryCtx } from "../_generated/server";
import { ROLE_RANK, type Role } from "./validators";

type Ctx = QueryCtx | MutationCtx;

export async function requireUser(ctx: Ctx): Promise<Id<"users">> {
  const userId = await getAuthUserId(ctx);
  if (!userId) throw new ConvexError("Sign in to continue.");
  return userId;
}

async function membershipFor(ctx: Ctx, workspaceId: Id<"workspaces">, userId: Id<"users">) {
  return await ctx.db
    .query("memberships")
    .withIndex("by_workspace_user", (q) => q.eq("workspaceId", workspaceId).eq("userId", userId))
    .unique();
}

export type Membership = { workspace: Doc<"workspaces">; role: Role; userId: Id<"users"> };

/**
 * Require that the signed-in user is a member of the workspace with at least minRole.
 * Agency members inherit access to client workspaces through workspace.agencyId.
 */
export async function requireMember(
  ctx: Ctx,
  workspaceId: Id<"workspaces">,
  minRole: Role,
): Promise<Membership> {
  const userId = await requireUser(ctx);
  return await requireMemberForUser(ctx, workspaceId, userId, minRole);
}

export async function requireMemberForUser(
  ctx: Ctx,
  workspaceId: Id<"workspaces">,
  userId: Id<"users">,
  minRole: Role,
): Promise<Membership> {
  const workspace = await ctx.db.get(workspaceId);
  if (!workspace) throw new ConvexError("Workspace not found.");

  const membership = await membershipFor(ctx, workspaceId, userId);
  let role: Role | null = membership ? (membership.role as Role) : null;

  if (!role && workspace.agencyId) {
    const agencyMembership = await membershipFor(ctx, workspace.agencyId, userId);
    if (agencyMembership) role = agencyMembership.role as Role;
  }

  if (!role) throw new ConvexError("You do not have access to this workspace.");
  if (ROLE_RANK[role] < ROLE_RANK[minRole]) {
    throw new ConvexError("You do not have permission to do this.");
  }
  return { workspace, role, userId };
}

export async function requireBotAccessForUser(
  ctx: Ctx,
  botId: Id<"bots">,
  userId: Id<"users">,
  minRole: Role,
): Promise<{ bot: Doc<"bots">; membership: Membership }> {
  const bot = await ctx.db.get(botId);
  if (!bot) throw new ConvexError("Bot not found.");
  const workspace = await ctx.db.get(bot.workspaceId);
  if (!workspace) throw new ConvexError("Workspace not found.");
  const direct = await membershipFor(ctx, bot.workspaceId, userId);
  let role: Role | null = direct ? (direct.role as Role) : null;
  if (!role && workspace.agencyId) {
    const agency = await membershipFor(ctx, workspace.agencyId, userId);
    if (agency) role = agency.role as Role;
  }
  if (!role) throw new ConvexError("You do not have access to this workspace.");
  if (ROLE_RANK[role] < ROLE_RANK[minRole]) {
    throw new ConvexError("You do not have permission to do this.");
  }
  return { bot, membership: { workspace, role, userId } };
}

export async function requireBotAccess(
  ctx: Ctx,
  botId: Id<"bots">,
  minRole: Role,
): Promise<{ bot: Doc<"bots">; membership: Membership }> {
  const userId = await requireUser(ctx);
  return await requireBotAccessForUser(ctx, botId, userId, minRole);
}


export async function isMemberOfWorkspace(
  ctx: Ctx,
  workspaceId: Id<"workspaces">,
  userId: Id<"users">,
): Promise<boolean> {
  const direct = await membershipFor(ctx, workspaceId, userId);
  if (direct) return true;
  const workspace = await ctx.db.get(workspaceId);
  if (workspace?.agencyId) {
    return (await membershipFor(ctx, workspace.agencyId, userId)) !== null;
  }
  return false;
}
