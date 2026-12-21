import { v } from "convex/values";
import { mutation, query } from "./_generated/server";
import type { MutationCtx, QueryCtx } from "./_generated/server";
import type { Doc, Id } from "./_generated/dataModel";
import { requireMember } from "./lib/authz";
import { periodKey } from "./lib/format";
import { summarizeClient } from "./agencyInternal";

function generatePublicKey(): string {
  const bytes = new Uint8Array(16);
  crypto.getRandomValues(bytes);
  let out = "";
  for (const b of bytes) out += b.toString(16).padStart(2, "0");
  return `pk_${out}`;
}

const HEX_COLOR = /^#[0-9a-fA-F]{6}$/;
const HOSTNAME_RE = /^(?=.{1,200}$)([a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,}$/;
const WHITE_LABEL_ERROR =
  "White-label branding is available on the Growth plan. Upgrade in Billing to use it.";

function newShareToken(): string {
  const bytes = new Uint8Array(32);
  crypto.getRandomValues(bytes);
  let out = "";
  for (const b of bytes) out += b.toString(16).padStart(2, "0");
  return out;
}

function normalizeDomain(value: string): string {
  return value
    .trim()
    .toLowerCase()
    .replace(/^https?:\/\//, "")
    .replace(/\/.*$/, "")
    .replace(/\.$/, "");
}

/**
 * White-label is allowed when the workspace plan allows it, or when the
 * workspace belongs to an agency workspace whose plan allows it.
 */
async function whiteLabelAllowed(
  ctx: QueryCtx | MutationCtx,
  workspace: Doc<"workspaces">,
): Promise<boolean> {
  const planKeys = [workspace.plan];
  if (workspace.agencyId) {
    const agency = await ctx.db.get(workspace.agencyId);
    if (agency) planKeys.push(agency.plan);
  }
  for (const key of planKeys) {
    const plan = await ctx.db
      .query("plans")
      .withIndex("by_key", (q) => q.eq("key", key))
      .unique();
    if (plan?.limits.whiteLabel) return true;
  }
  return false;
}

export const clients = query({
  args: { workspaceId: v.id("workspaces") },
  handler: async (ctx, args) => {
    const { workspace, role } = await requireMember(ctx, args.workspaceId, "viewer");
    if (workspace.kind !== "agency") {
      return { isAgency: false as const, role, clients: [] };
    }
    const rows = await ctx.db
      .query("workspaces")
      .withIndex("by_agency", (q) => q.eq("agencyId", args.workspaceId))
      .take(200);
    const summaries = [];
    for (const row of rows) {
      summaries.push(await summarizeClient(ctx, row));
    }
    summaries.sort((a, b) => a.name.localeCompare(b.name));
    return { isAgency: true as const, role, clients: summaries };
  },
});

export const createClient = mutation({
  args: {
    agencyWorkspaceId: v.id("workspaces"),
    name: v.string(),
    botName: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const { userId, role } = await requireMember(ctx, args.agencyWorkspaceId, "admin");
    const agency = await ctx.db.get(args.agencyWorkspaceId);
    if (!agency) throw new Error("Workspace not found.");
    if (agency.kind !== "agency") {
      throw new Error("Only an agency workspace can add client workspaces.");
    }
    const name = args.name.trim();
    if (!name) throw new Error("Give the client workspace a name.");
    if (name.length > 80) throw new Error("Use 80 characters or fewer.");
    const botName = args.botName?.trim() ?? "";
    if (botName.length > 80) throw new Error("Use 80 characters or fewer for the bot name.");

    const workspaceId = await ctx.db.insert("workspaces", {
      name,
      kind: "business",
      plan: "free",
      agencyId: args.agencyWorkspaceId,
      timezone: "Africa/Lagos",
      setup: { sourcesAdded: false, reviewed: false, tested: false, installed: false },
    });
    await ctx.db.insert("memberships", { workspaceId, userId, role: "owner" });
    await ctx.db.insert("subscriptions", { workspaceId, planKey: "free", status: "free" });
    await ctx.db.insert("usage", {
      workspaceId,
      period: periodKey(Date.now(), "Africa/Lagos"),
      conversations: 0,
      pagesCrawled: 0,
      tokensIn: 0,
      tokensOut: 0,
    });

    let botId: Id<"bots"> | null = null;
    if (botName) {
      botId = await ctx.db.insert("bots", {
        workspaceId,
        name: botName,
        publicKey: generatePublicKey(),
        status: "draft",
        personality: {
          tone: "friendly",
          languages: ["en"],
          greeting: `Hi, welcome to ${botName}. Ask me anything.`,
        },
        proactivity: "answer",
        rules: { avoidTopics: [], escalateOn: [] },
        widget: { accent: "#0E8F63", position: "right", allowedDomains: [] },
      });
    }

    await ctx.db.insert("activity", {
      workspaceId,
      botId: botId ?? undefined,
      actor: "owner",
      actorUserId: userId,
      action: "agency.client_created",
      targetType: "workspace",
      targetId: workspaceId,
      summary: `Created client workspace ${name}${agency ? ` under ${agency.name}` : ""}`,
    });
    await ctx.db.insert("activity", {
      workspaceId: args.agencyWorkspaceId,
      actor: "owner",
      actorUserId: userId,
      action: "agency.client_created",
      targetType: "workspace",
      targetId: workspaceId,
      summary: `Added client workspace ${name}`,
    });
    return { workspaceId, botId, role };
  },
});

export const brandingSettings = query({
  args: { workspaceId: v.id("workspaces") },
  handler: async (ctx, args) => {
    const { workspace, role } = await requireMember(ctx, args.workspaceId, "viewer");
    const allowed = await whiteLabelAllowed(ctx, workspace);
    const brand = workspace.branding;
    const logoUrl = brand?.logoStorageId ? await ctx.storage.getUrl(brand.logoStorageId) : null;
    return {
      role,
      whiteLabelAllowed: allowed,
      branding: brand
        ? {
            name: brand.name,
            accent: brand.accent ?? null,
            customDomain: brand.customDomain ?? null,
            logoUrl,
          }
        : null,
    };
  },
});

export const generateBrandingLogoUploadUrl = mutation({
  args: { workspaceId: v.id("workspaces") },
  handler: async (ctx, args) => {
    const { workspace } = await requireMember(ctx, args.workspaceId, "admin");
    if (!(await whiteLabelAllowed(ctx, workspace))) throw new Error(WHITE_LABEL_ERROR);
    return await ctx.storage.generateUploadUrl();
  },
});

export const setBranding = mutation({
  args: {
    workspaceId: v.id("workspaces"),
    name: v.string(),
    logoStorageId: v.optional(v.id("_storage")),
    accent: v.optional(v.string()),
    customDomain: v.optional(v.string()),
    removeLogo: v.optional(v.boolean()),
  },
  handler: async (ctx, args) => {
    const { userId, workspace } = await requireMember(ctx, args.workspaceId, "admin");
    if (!(await whiteLabelAllowed(ctx, workspace))) throw new Error(WHITE_LABEL_ERROR);
    const name = args.name.trim();
    if (!name) throw new Error("Give the brand a name.");
    if (name.length > 80) throw new Error("Use 80 characters or fewer.");
    let accent: string | undefined;
    if (args.accent !== undefined && args.accent.trim() !== "") {
      const candidate = args.accent.trim();
      if (!HEX_COLOR.test(candidate)) {
        throw new Error("Accent must be a hex color like #0E8F63.");
      }
      accent = candidate.toLowerCase();
    }
    let customDomain: string | undefined;
    if (args.customDomain !== undefined && args.customDomain.trim() !== "") {
      customDomain = normalizeDomain(args.customDomain);
      if (!HOSTNAME_RE.test(customDomain)) {
        throw new Error("Enter a domain like chat.business.com.");
      }
    }
    const previous = workspace.branding;
    let logoStorageId = previous?.logoStorageId;
    if (args.removeLogo) {
      if (logoStorageId) await ctx.storage.delete(logoStorageId);
      logoStorageId = undefined;
    }
    if (args.logoStorageId !== undefined) {
      const url = await ctx.storage.getUrl(args.logoStorageId);
      if (!url) throw new Error("Logo upload was not found. Upload it again.");
      if (logoStorageId && logoStorageId !== args.logoStorageId) {
        await ctx.storage.delete(logoStorageId);
      }
      logoStorageId = args.logoStorageId;
    }
    const branding = {
      name,
      ...(logoStorageId ? { logoStorageId } : {}),
      ...(accent ? { accent } : {}),
      ...(customDomain ? { customDomain } : {}),
    };
    await ctx.db.patch(args.workspaceId, { branding });
    await ctx.db.insert("activity", {
      workspaceId: args.workspaceId,
      actor: "owner",
      actorUserId: userId,
      action: "branding.updated",
      targetType: "workspace",
      targetId: args.workspaceId,
      summary: `Updated white-label branding to ${name}`,
    });
    const logoUrl = logoStorageId ? await ctx.storage.getUrl(logoStorageId) : null;
    return { branding, logoUrl };
  },
});

export const createShareLink = mutation({
  args: {
    workspaceId: v.id("workspaces"),
    botId: v.optional(v.id("bots")),
    expiresInDays: v.optional(v.number()),
  },
  handler: async (ctx, args) => {
    const { userId } = await requireMember(ctx, args.workspaceId, "admin");
    let botId: Id<"bots"> | undefined;
    if (args.botId) {
      const bot = await ctx.db.get(args.botId);
      if (!bot || bot.workspaceId !== args.workspaceId) {
        throw new Error("That bot does not belong to this workspace.");
      }
      botId = bot._id;
    }
    let expiresAt: number | undefined;
    const now = Date.now();
    if (args.expiresInDays !== undefined) {
      if (!Number.isInteger(args.expiresInDays) || args.expiresInDays < 1 || args.expiresInDays > 365) {
        throw new Error("Share link expiry must be between 1 and 365 days.");
      }
      expiresAt = now + args.expiresInDays * 24 * 60 * 60 * 1000;
    }
    const token = newShareToken();
    const linkId = await ctx.db.insert("shareLinks", {
      workspaceId: args.workspaceId,
      ...(botId ? { botId } : {}),
      token,
      kind: "client_report",
      ...(expiresAt ? { expiresAt } : {}),
    });
    await ctx.db.insert("activity", {
      workspaceId: args.workspaceId,
      actor: "owner",
      actorUserId: userId,
      action: "report.share_link_created",
      targetType: "shareLink",
      targetId: linkId,
      summary: `Created a client report link${botId ? " for one bot" : ""}`,
    });
    return {
      linkId,
      token,
      workspaceId: args.workspaceId,
      botId: botId ?? null,
      expiresAt: expiresAt ?? null,
      createdAt: now,
    };
  },
});

const REPORT_DAYS = 30;
const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * Public client report read through a share link token. Returns only display
 * fields: branding, period stats and top questions. Never returns workspace or
 * bot ids, members, leads, credentials, visitor details or message transcripts.
 */
export const clientReport = query({
  args: { token: v.string() },
  handler: async (ctx, args) => {
    const token = args.token.trim();
    if (!token) return null;
    const link = await ctx.db
      .query("shareLinks")
      .withIndex("by_token", (q) => q.eq("token", token))
      .unique();
    if (!link || link.kind !== "client_report") return null;
    const now = Date.now();
    if (link.expiresAt !== undefined && link.expiresAt <= now) return null;
    const workspace = await ctx.db.get(link.workspaceId);
    if (!workspace) return null;

    let bots = await ctx.db
      .query("bots")
      .withIndex("by_workspace", (q) => q.eq("workspaceId", link.workspaceId))
      .take(100);
    if (link.botId) bots = bots.filter((bot) => bot._id === link.botId);

    const cutoff = now - REPORT_DAYS * DAY_MS;
    let conversations = 0;
    let resolvedByBot = 0;
    let handedOff = 0;
    const questions = new Map<string, { question: string; answered: number; unanswered: number }>();

    for (const bot of bots) {
      const convs = await ctx.db
        .query("conversations")
        .withIndex("by_bot_lastMessage", (q) => q.eq("botId", bot._id))
        .order("desc")
        .take(500);
      for (const conversation of convs) {
        if (conversation.channel === "sandbox") continue;
        if (conversation._creationTime < cutoff) continue;
        conversations += 1;
        if (conversation.resolvedByBot) resolvedByBot += 1;
        else if (conversation.status === "handoff" || conversation.status === "owner") handedOff += 1;
        const messages = await ctx.db
          .query("messages")
          .withIndex("by_conversation", (q) => q.eq("conversationId", conversation._id))
          .order("asc")
          .take(100);
        for (let i = 0; i < messages.length; i++) {
          const message = messages[i];
          if (message.role !== "customer") continue;
          const nextBot = messages.slice(i + 1).find((m) => m.role === "bot");
          const answered = nextBot?.meta?.decision === "answered";
          const normalized = message.content.trim().toLowerCase().replace(/\s+/g, " ").slice(0, 200);
          if (!normalized) continue;
          const row = questions.get(normalized) ?? {
            question: message.content.trim().slice(0, 200),
            answered: 0,
            unanswered: 0,
          };
          if (answered) row.answered += 1;
          else row.unanswered += 1;
          questions.set(normalized, row);
        }
      }
    }

    const topQuestions = [...questions.values()]
      .map((row) => ({ question: row.question, count: row.answered + row.unanswered }))
      .sort((a, b) => b.count - a.count || a.question.localeCompare(b.question))
      .slice(0, 5);

    let brand = workspace.branding;
    if (!brand && workspace.agencyId) {
      const agency = await ctx.db.get(workspace.agencyId);
      brand = agency?.branding;
    }
    const branding = brand
      ? {
          name: brand.name,
          accent: brand.accent ?? null,
          logoUrl: brand.logoStorageId ? await ctx.storage.getUrl(brand.logoStorageId) : null,
        }
      : null;

    const from = new Date(now - (REPORT_DAYS - 1) * DAY_MS).toISOString().slice(0, 10);
    const to = new Date(now).toISOString().slice(0, 10);
    return {
      businessName: workspace.name,
      branding,
      period: { days: REPORT_DAYS, from, to },
      stats: {
        conversations,
        resolvedByBot,
        handedOff,
        resolutionRate: conversations > 0 ? resolvedByBot / conversations : null,
      },
      topQuestions,
    };
  },
});
