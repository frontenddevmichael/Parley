import { v } from "convex/values";
import { mutation, query } from "./_generated/server";
import { internal } from "./_generated/api";
import { requireMember, requireUser } from "./lib/authz";
import { checkLimit, limitMessage } from "./lib/limits";
import type { MutationCtx, QueryCtx } from "./_generated/server";
import type { Id } from "./_generated/dataModel";

const roleValidator = v.union(
  v.literal("owner"),
  v.literal("admin"),
  v.literal("editor"),
  v.literal("viewer"),
);

const INVITE_TTL_MS = 7 * 24 * 60 * 60 * 1000;
const ROLE_ORDER: Record<string, number> = { owner: 0, admin: 1, editor: 2, viewer: 3 };
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function normalizeEmail(value: string): string {
  return value.trim().toLowerCase();
}

function newToken(): string {
  return `${crypto.randomUUID().replace(/-/g, "")}${crypto.randomUUID().replace(/-/g, "")}`;
}

async function activePendingInvites(ctx: QueryCtx | MutationCtx, workspaceId: Id<"workspaces">) {
  const invites = await ctx.db
    .query("invites")
    .withIndex("by_workspace", (q) => q.eq("workspaceId", workspaceId))
    .collect();
  const now = Date.now();
  return invites.filter((invite) => !invite.acceptedAt && invite.expiresAt > now);
}

async function logTeamActivity(
  ctx: MutationCtx,
  args: {
    workspaceId: Id<"workspaces">;
    userId: Id<"users">;
    action: string;
    targetType: string;
    targetId: string;
    summary: string;
  },
) {
  await ctx.db.insert("activity", {
    workspaceId: args.workspaceId,
    actor: "owner",
    actorUserId: args.userId,
    action: args.action,
    targetType: args.targetType,
    targetId: args.targetId,
    summary: args.summary,
  });
}

export const members = query({
  args: { workspaceId: v.id("workspaces") },
  handler: async (ctx, args) => {
    const { userId, role } = await requireMember(ctx, args.workspaceId, "viewer");
    const memberships = await ctx.db
      .query("memberships")
      .withIndex("by_workspace", (q) => q.eq("workspaceId", args.workspaceId))
      .collect();
    const rows = [];
    for (const membership of memberships) {
      const user = await ctx.db.get(membership.userId);
      rows.push({
        _id: membership._id,
        userId: membership.userId,
        name: user?.name ?? null,
        email: user?.email ?? null,
        image: user?.image ?? null,
        role: membership.role,
        isSelf: membership.userId === userId,
      });
    }
    rows.sort((a, b) => {
      const rank = (ROLE_ORDER[a.role] ?? 9) - (ROLE_ORDER[b.role] ?? 9);
      if (rank !== 0) return rank;
      return (a.name ?? a.email ?? "").localeCompare(b.name ?? b.email ?? "");
    });

    const invites = await ctx.db
      .query("invites")
      .withIndex("by_workspace", (q) => q.eq("workspaceId", args.workspaceId))
      .collect();
    const now = Date.now();
    const pending = invites
      .filter((invite) => !invite.acceptedAt)
      .sort((a, b) => a.expiresAt - b.expiresAt)
      .map((invite) => ({
        _id: invite._id,
        email: invite.email,
        role: invite.role,
        expiresAt: invite.expiresAt,
        expired: invite.expiresAt <= now,
      }));
    const limit = await checkLimit(ctx, args.workspaceId, "members");
    return {
      role,
      members: rows,
      invites: pending,
      seats: {
        used: rows.length,
        limit: limit.limit,
        pending: pending.filter((invite) => !invite.expired).length,
      },
    };
  },
});

export const invite = mutation({
  args: {
    workspaceId: v.id("workspaces"),
    email: v.string(),
    role: roleValidator,
  },
  handler: async (ctx, args) => {
    const { userId, role: actorRole } = await requireMember(ctx, args.workspaceId, "admin");
    if (args.role === "owner") {
      throw new Error("A workspace has one owner. Invite admins, editors or viewers.");
    }
    if (args.role === "admin" && actorRole !== "owner") {
      throw new Error("Only the owner can invite admins.");
    }
    const email = normalizeEmail(args.email);
    if (!EMAIL_RE.test(email)) {
      throw new Error("Enter a valid email address.");
    }

    const existingUser = await ctx.db
      .query("users")
      .withIndex("email", (q) => q.eq("email", email))
      .first();
    if (existingUser) {
      const membership = await ctx.db
        .query("memberships")
        .withIndex("by_workspace_user", (q) =>
          q.eq("workspaceId", args.workspaceId).eq("userId", existingUser._id),
        )
        .unique();
      if (membership) throw new Error("That person is already on the team.");
    }

    const check = await checkLimit(ctx, args.workspaceId, "members");
    const pending = await activePendingInvites(ctx, args.workspaceId);
    const pendingForEmail = pending.find((row) => row.email === email);
    const pendingCount = pending.filter((row) => row._id !== pendingForEmail?._id).length;
    if (!pendingForEmail && (!check.allowed || check.used + pendingCount >= check.limit)) {
      throw new Error(check.message ?? limitMessage("members", check.limit));
    }

    const expiresAt = Date.now() + INVITE_TTL_MS;
    let inviteId: Id<"invites">;
    if (pendingForEmail) {
      inviteId = pendingForEmail._id;
      await ctx.db.patch(inviteId, {
        role: args.role,
        token: newToken(),
        invitedBy: userId,
        expiresAt,
      });
    } else {
      inviteId = await ctx.db.insert("invites", {
        workspaceId: args.workspaceId,
        email,
        role: args.role,
        token: newToken(),
        invitedBy: userId,
        expiresAt,
      });
    }
    const row = await ctx.db.get(inviteId);
    const workspace = await ctx.db.get(args.workspaceId);
    if (pendingForEmail) {
      await logTeamActivity(ctx, {
        workspaceId: args.workspaceId,
        userId,
        action: "team.invite_renewed",
        targetType: "invite",
        targetId: inviteId,
        summary: `Re-sent the invite to ${email} as ${args.role}`,
      });
    } else {
      await logTeamActivity(ctx, {
        workspaceId: args.workspaceId,
        userId,
        action: "team.invited",
        targetType: "invite",
        targetId: inviteId,
        summary: `Invited ${email} as ${args.role}`,
      });
    }
    const emailConfigured = Boolean(process.env.RESEND_API_KEY && process.env.SITE_URL);
    if (emailConfigured) {
      await ctx.scheduler.runAfter(0, internal.handoffEmail.sendInviteEmail, {
        workspaceId: args.workspaceId,
        inviteId,
      });
    }
    return {
      inviteId,
      token: row?.token ?? "",
      workspaceName: workspace?.name ?? "your workspace",
      email,
      emailConfigured,
    };
  },
});

export const revokeInvite = mutation({
  args: { inviteId: v.id("invites") },
  handler: async (ctx, args) => {
    const row = await ctx.db.get(args.inviteId);
    if (!row) throw new Error("Invite not found.");
    const { userId } = await requireMember(ctx, row.workspaceId, "admin");
    await ctx.db.delete(args.inviteId);
    await logTeamActivity(ctx, {
      workspaceId: row.workspaceId,
      userId,
      action: "team.invite_revoked",
      targetType: "invite",
      targetId: args.inviteId,
      summary: `Revoked the invite to ${row.email}`,
    });
  },
});

export const setRole = mutation({
  args: {
    workspaceId: v.id("workspaces"),
    memberId: v.id("memberships"),
    role: roleValidator,
  },
  handler: async (ctx, args) => {
    const { userId, role: actorRole } = await requireMember(ctx, args.workspaceId, "admin");
    if (args.role === "owner") {
      throw new Error("A workspace has one owner. Choose admin, editor or viewer.");
    }
    const target = await ctx.db.get(args.memberId);
    if (!target || target.workspaceId !== args.workspaceId) {
      throw new Error("Team member not found.");
    }
    if (target.role === "owner") {
      throw new Error("The workspace owner's role cannot be changed.");
    }
    if (target.userId === userId) {
      throw new Error("You cannot change your own role.");
    }
    if (actorRole !== "owner") {
      if (target.role === "admin") throw new Error("Only the owner can change an admin's role.");
      if (args.role === "admin") throw new Error("Only the owner can make someone an admin.");
    }
    if (target.role === args.role) return;
    const user = await ctx.db.get(target.userId);
    await ctx.db.patch(args.memberId, { role: args.role });
    await logTeamActivity(ctx, {
      workspaceId: args.workspaceId,
      userId,
      action: "team.role_changed",
      targetType: "membership",
      targetId: args.memberId,
      summary: `Changed ${user?.name ?? user?.email ?? "a member"} from ${target.role} to ${args.role}`,
    });
  },
});

export const removeMember = mutation({
  args: {
    workspaceId: v.id("workspaces"),
    memberId: v.id("memberships"),
  },
  handler: async (ctx, args) => {
    const { userId, role: actorRole } = await requireMember(ctx, args.workspaceId, "admin");
    const target = await ctx.db.get(args.memberId);
    if (!target || target.workspaceId !== args.workspaceId) {
      throw new Error("Team member not found.");
    }
    if (target.role === "owner") {
      throw new Error("The workspace owner cannot be removed.");
    }
    if (target.userId === userId) {
      throw new Error("You cannot remove yourself.");
    }
    if (actorRole !== "owner" && target.role === "admin") {
      throw new Error("Only the owner can remove an admin.");
    }
    const user = await ctx.db.get(target.userId);
    await ctx.db.delete(args.memberId);
    const profile = await ctx.db
      .query("userProfiles")
      .withIndex("by_user", (q) => q.eq("userId", target.userId))
      .unique();
    if (profile?.defaultWorkspaceId === args.workspaceId) {
      const nextMembership = await ctx.db
        .query("memberships")
        .withIndex("by_user", (q) => q.eq("userId", target.userId))
        .first();
      await ctx.db.patch(profile._id, {
        defaultWorkspaceId: nextMembership?.workspaceId ?? undefined,
      });
    }
    await logTeamActivity(ctx, {
      workspaceId: args.workspaceId,
      userId,
      action: "team.member_removed",
      targetType: "membership",
      targetId: args.memberId,
      summary: `Removed ${user?.name ?? user?.email ?? "a member"} from the team`,
    });
  },
});

export const inviteByToken = query({
  args: { token: v.string() },
  handler: async (ctx, args) => {
    const userId = await requireUser(ctx);
    const invite = await ctx.db
      .query("invites")
      .withIndex("by_token", (q) => q.eq("token", args.token))
      .unique();
    if (!invite) throw new Error("This invite link is not valid.");
    const workspace = await ctx.db.get(invite.workspaceId);
    if (!workspace) throw new Error("This invite link is not valid.");
    const inviter = await ctx.db.get(invite.invitedBy);
    const me = await ctx.db.get(userId);
    const membership = await ctx.db
      .query("memberships")
      .withIndex("by_workspace_user", (q) =>
        q.eq("workspaceId", invite.workspaceId).eq("userId", userId),
      )
      .unique();
    const now = Date.now();
    return {
      workspaceName: workspace.name,
      role: invite.role,
      email: invite.email,
      invitedByName: inviter?.name ?? null,
      expiresAt: invite.expiresAt,
      accepted: Boolean(invite.acceptedAt),
      expired: invite.expiresAt <= now,
      alreadyMember: Boolean(membership),
      emailMatches: !me?.email || normalizeEmail(me.email) === invite.email,
    };
  },
});

export const acceptInvite = mutation({
  args: { token: v.string() },
  handler: async (ctx, args) => {
    const userId = await requireUser(ctx);
    const invite = await ctx.db
      .query("invites")
      .withIndex("by_token", (q) => q.eq("token", args.token))
      .unique();
    if (!invite) throw new Error("This invite link is not valid.");
    if (invite.acceptedAt) throw new Error("This invite was already accepted.");
    if (invite.expiresAt <= Date.now()) {
      throw new Error("This invite has expired. Ask the workspace admin for a new one.");
    }
    const workspace = await ctx.db.get(invite.workspaceId);
    if (!workspace) throw new Error("This invite link is not valid.");
    const me = await ctx.db.get(userId);
    if (me?.email && normalizeEmail(me.email) !== invite.email) {
      throw new Error(`Sign in with the email address this invite was sent to (${invite.email}).`);
    }

    const existing = await ctx.db
      .query("memberships")
      .withIndex("by_workspace_user", (q) =>
        q.eq("workspaceId", invite.workspaceId).eq("userId", userId),
      )
      .unique();
    if (existing) {
      await ctx.db.patch(invite._id, { acceptedAt: Date.now() });
      return { workspaceId: invite.workspaceId, alreadyMember: true };
    }

    const check = await checkLimit(ctx, invite.workspaceId, "members");
    if (!check.allowed) {
      throw new Error(check.message ?? limitMessage("members", check.limit));
    }
    await ctx.db.insert("memberships", {
      workspaceId: invite.workspaceId,
      userId,
      role: invite.role,
    });
    await ctx.db.patch(invite._id, { acceptedAt: Date.now() });
    const profile = await ctx.db
      .query("userProfiles")
      .withIndex("by_user", (q) => q.eq("userId", userId))
      .unique();
    if (profile) {
      if (!profile.defaultWorkspaceId) {
        await ctx.db.patch(profile._id, { defaultWorkspaceId: invite.workspaceId });
      }
    } else {
      await ctx.db.insert("userProfiles", {
        userId,
        defaultWorkspaceId: invite.workspaceId,
        theme: "system",
        notify: { email: true, whatsapp: false, inApp: true },
      });
    }
    await logTeamActivity(ctx, {
      workspaceId: invite.workspaceId,
      userId,
      action: "team.member_joined",
      targetType: "membership",
      targetId: userId,
      summary: `${me?.name ?? me?.email ?? "A new member"} joined as ${invite.role}`,
    });
    return { workspaceId: invite.workspaceId, alreadyMember: false };
  },
});
