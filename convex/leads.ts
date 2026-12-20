import { v } from "convex/values";
import { getAuthUserId } from "@convex-dev/auth/server";
import { action, query } from "./_generated/server";
import { internal } from "./_generated/api";
import { requireMember } from "./lib/authz";
import { decrypt, encrypt } from "./lib/crypto";
import { buildLeadsCsv } from "./lib/csv";
import { collectLeadRows, SHEETS_OWNER_REF } from "./leadsInternal";

const SHEETS_URL_PATTERN = /^https:\/\/script\.google\.com\/macros\/s\/[A-Za-z0-9_-]+\/exec$/;

export const list = query({
  args: {
    workspaceId: v.id("workspaces"),
    botId: v.optional(v.id("bots")),
    search: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const { role } = await requireMember(ctx, args.workspaceId, "viewer");
    const items = await collectLeadRows(ctx, {
      workspaceId: args.workspaceId,
      ...(args.botId ? { botId: args.botId } : {}),
      ...(args.search ? { search: args.search } : {}),
    });
    return { role, items };
  },
});

export const settings = query({
  args: { workspaceId: v.id("workspaces") },
  handler: async (ctx, args) => {
    const { role } = await requireMember(ctx, args.workspaceId, "viewer");
    const secret = await ctx.db
      .query("channelSecrets")
      .withIndex("by_owner", (q) =>
        q.eq("workspaceId", args.workspaceId).eq("ownerRef", SHEETS_OWNER_REF),
      )
      .first();
    return { configured: Boolean(secret), role };
  },
});

export const saveSheetWebhook = action({
  args: { workspaceId: v.id("workspaces"), url: v.string() },
  handler: async (ctx, args): Promise<{ configured: boolean }> => {
    const userId = await getAuthUserId(ctx);
    if (!userId) throw new Error("Sign in to continue.");
    const url = args.url.trim();
    if (!SHEETS_URL_PATTERN.test(url)) {
      throw new Error("Paste the Google Apps Script web app URL. It starts with https://script.google.com/macros/s/ and ends with /exec.");
    }
    await ctx.runQuery(internal.leadsInternal.prepareSaveSheet, {
      workspaceId: args.workspaceId,
      userId,
    });
    const encrypted = await encrypt(url);
    return await ctx.runMutation(internal.leadsInternal.storeSheetSecret, {
      workspaceId: args.workspaceId,
      userId,
      ciphertext: encrypted.ciphertext,
      iv: encrypted.iv,
    });
  },
});

export const exportCsv = action({
  args: {
    workspaceId: v.id("workspaces"),
    botId: v.optional(v.id("bots")),
    search: v.optional(v.string()),
  },
  handler: async (
    ctx,
    args,
  ): Promise<{ filename: string; csv: string; rowCount: number }> => {
    const userId = await getAuthUserId(ctx);
    if (!userId) throw new Error("Sign in to continue.");
    await ctx.runQuery(internal.leadsInternal.prepareExport, {
      workspaceId: args.workspaceId,
      userId,
    });
    const rows = await ctx.runQuery(internal.leadsInternal.rowsForExport, {
      workspaceId: args.workspaceId,
      ...(args.botId ? { botId: args.botId } : {}),
      ...(args.search ? { search: args.search } : {}),
    });
    const csv = buildLeadsCsv(rows);
    const day = new Date().toISOString().slice(0, 10);
    return { filename: `parley-leads-${day}.csv`, csv, rowCount: rows.length };
  },
});

export const syncToSheet = action({
  args: {
    workspaceId: v.id("workspaces"),
    botId: v.optional(v.id("bots")),
  },
  handler: async (
    ctx,
    args,
  ): Promise<{ synced: number; syncedAt: number }> => {
    const userId = await getAuthUserId(ctx);
    if (!userId) throw new Error("Sign in to continue.");
    const prepared: { secret: { ciphertext: string; iv: string } } = await ctx.runQuery(
      internal.leadsInternal.prepareSync,
      { workspaceId: args.workspaceId, userId },
    );
    let webhookUrl: string;
    try {
      webhookUrl = await decrypt(prepared.secret);
    } catch {
      throw new Error("Google Sheets is not configured: set ENCRYPTION_KEY in the Convex deployment environment.");
    }
    const rows = await ctx.runQuery(internal.leadsInternal.rowsForExport, {
      workspaceId: args.workspaceId,
      ...(args.botId ? { botId: args.botId } : {}),
    });
    const syncedAt = Date.now();
    if (rows.length === 0) return { synced: 0, syncedAt };

    let response: Response;
    try {
      response = await fetch(webhookUrl, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          source: "parley",
          syncedAt: new Date(syncedAt).toISOString(),
          rows: rows.map((row) => ({
            name: row.name ?? "",
            phone: row.phone ?? "",
            email: row.email ?? "",
            note: row.note ?? "",
            bot: row.botName,
            firstMessage: row.firstMessage,
            createdAt: new Date(row.createdAt).toISOString(),
            conversationId: row.conversationId,
          })),
        }),
      });
    } catch {
      throw new Error("Could not reach Google Sheets. Check the webhook URL and try again.");
    }
    if (!response.ok) {
      throw new Error(`Google Sheets returned an error (HTTP ${response.status}). Check the webhook deployment and try again.`);
    }
    const leadIds = rows.map((row) => row._id as never);
    const synced: number = await ctx.runMutation(internal.leadsInternal.markSynced, {
      workspaceId: args.workspaceId,
      leadIds,
      syncedAt,
    });
    await ctx.runMutation(internal.activity.log, {
      workspaceId: args.workspaceId,
      actor: "owner",
      actorUserId: userId,
      action: "leads.synced_to_sheet",
      targetType: "leads",
      targetId: SHEETS_OWNER_REF,
      summary: `Synced ${synced} leads to Google Sheets`,
    });
    return { synced, syncedAt };
  },
});
