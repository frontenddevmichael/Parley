import { v } from "convex/values";
import { internalMutation, internalQuery } from "./_generated/server";
import type { QueryCtx } from "./_generated/server";
import { requireMemberForUser } from "./lib/authz";

export const SHEETS_OWNER_REF = "sheets";

export type LeadRow = {
  _id: string;
  conversationId: string;
  botId: string;
  botName: string;
  name?: string;
  phone?: string;
  email?: string;
  note?: string;
  firstMessage: string;
  conversationStatus: string;
  channel?: string;
  createdAt: number;
  syncedToSheetAt?: number;
};

export async function collectLeadRows(
  ctx: QueryCtx,
  opts: { workspaceId: string; botId?: string; search?: string },
): Promise<LeadRow[]> {
  const rows = opts.botId
    ? await ctx.db
        .query("leads")
        .withIndex("by_bot", (q) => q.eq("botId", opts.botId as never))
        .order("desc")
        .take(200)
    : await ctx.db
        .query("leads")
        .withIndex("by_workspace", (q) => q.eq("workspaceId", opts.workspaceId as never))
        .order("desc")
        .take(200);
  const search = opts.search?.trim().toLowerCase() ?? "";
  const botNames = new Map<string, string>();
  const out: LeadRow[] = [];
  for (const row of rows) {
    if (row.workspaceId !== opts.workspaceId) continue;
    if (opts.botId && row.botId !== opts.botId) continue;
    let botName = botNames.get(row.botId);
    if (botName === undefined) {
      const bot = await ctx.db.get(row.botId);
      botName = bot?.name ?? "Assistant";
      botNames.set(row.botId, botName);
    }
    const conversation = await ctx.db.get(row.conversationId);
    const messages = await ctx.db
      .query("messages")
      .withIndex("by_conversation", (q) => q.eq("conversationId", row.conversationId))
      .order("asc")
      .take(20);
    const firstMessage =
      messages.find((message) => message.role === "customer")?.content ??
      conversation?.lastMessagePreview ??
      "";
    const item: LeadRow = {
      _id: row._id,
      conversationId: row.conversationId,
      botId: row.botId,
      botName,
      ...(row.name ? { name: row.name } : {}),
      ...(row.phone ? { phone: row.phone } : {}),
      ...(row.email ? { email: row.email } : {}),
      ...(row.note ? { note: row.note } : {}),
      firstMessage,
      conversationStatus: conversation?.status ?? "open",
      ...(conversation?.channel ? { channel: conversation.channel } : {}),
      createdAt: row._creationTime,
      ...(row.syncedToSheetAt ? { syncedToSheetAt: row.syncedToSheetAt } : {}),
    };
    if (search) {
      const hay = `${item.name ?? ""} ${item.phone ?? ""} ${item.email ?? ""} ${item.note ?? ""} ${item.botName} ${item.firstMessage}`.toLowerCase();
      if (!hay.includes(search)) continue;
    }
    out.push(item);
  }
  return out;
}

export const rowsForExport = internalQuery({
  args: {
    workspaceId: v.id("workspaces"),
    botId: v.optional(v.id("bots")),
    search: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    return await collectLeadRows(ctx, {
      workspaceId: args.workspaceId,
      ...(args.botId ? { botId: args.botId } : {}),
      ...(args.search ? { search: args.search } : {}),
    });
  },
});

export const prepareExport = internalQuery({
  args: { workspaceId: v.id("workspaces"), userId: v.id("users") },
  handler: async (ctx, args) => {
    await requireMemberForUser(ctx, args.workspaceId, args.userId, "viewer");
    return { workspaceId: args.workspaceId };
  },
});

export const prepareSaveSheet = internalQuery({
  args: { workspaceId: v.id("workspaces"), userId: v.id("users") },
  handler: async (ctx, args) => {
    await requireMemberForUser(ctx, args.workspaceId, args.userId, "editor");
    return { workspaceId: args.workspaceId };
  },
});

export const storeSheetSecret = internalMutation({
  args: {
    workspaceId: v.id("workspaces"),
    userId: v.id("users"),
    ciphertext: v.string(),
    iv: v.string(),
  },
  handler: async (ctx, args) => {
    const existing = await ctx.db
      .query("channelSecrets")
      .withIndex("by_owner", (q) =>
        q.eq("workspaceId", args.workspaceId).eq("ownerRef", SHEETS_OWNER_REF),
      )
      .first();
    if (existing) {
      await ctx.db.patch(existing._id, { ciphertext: args.ciphertext, iv: args.iv });
    } else {
      await ctx.db.insert("channelSecrets", {
        workspaceId: args.workspaceId,
        ownerRef: SHEETS_OWNER_REF,
        ciphertext: args.ciphertext,
        iv: args.iv,
      });
    }
    await ctx.db.insert("activity", {
      workspaceId: args.workspaceId,
      actor: "owner",
      actorUserId: args.userId,
      action: "leads.sheets_connected",
      targetType: "leads",
      targetId: SHEETS_OWNER_REF,
      summary: "Connected a Google Sheets webhook",
    });
    return { configured: true };
  },
});

export const prepareSync = internalQuery({
  args: { workspaceId: v.id("workspaces"), userId: v.id("users") },
  handler: async (ctx, args) => {
    await requireMemberForUser(ctx, args.workspaceId, args.userId, "editor");
    const secret = await ctx.db
      .query("channelSecrets")
      .withIndex("by_owner", (q) =>
        q.eq("workspaceId", args.workspaceId).eq("ownerRef", SHEETS_OWNER_REF),
      )
      .first();
    if (!secret) {
      throw new Error("Google Sheets is not connected. Add your Sheets webhook URL first.");
    }
    return { secret: { ciphertext: secret.ciphertext, iv: secret.iv } };
  },
});

export const markSynced = internalMutation({
  args: {
    workspaceId: v.id("workspaces"),
    leadIds: v.array(v.id("leads")),
    syncedAt: v.number(),
  },
  handler: async (ctx, args) => {
    let count = 0;
    for (const leadId of args.leadIds) {
      const lead = await ctx.db.get(leadId);
      if (!lead || lead.workspaceId !== args.workspaceId) continue;
      await ctx.db.patch(lead._id, { syncedToSheetAt: args.syncedAt });
      count += 1;
    }
    return count;
  },
});
