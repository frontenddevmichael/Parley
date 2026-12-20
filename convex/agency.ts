import { v } from "convex/values";
import { mutation, query } from "./_generated/server";
import type { Id } from "./_generated/dataModel";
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
