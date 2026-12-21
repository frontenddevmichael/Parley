import { v } from "convex/values";
import { getAuthUserId } from "@convex-dev/auth/server";
import { action, mutation, query } from "../_generated/server";
import { internal } from "../_generated/api";
import type { Id } from "../_generated/dataModel";
import { requireBotAccess } from "../lib/authz";
import { decrypt, encrypt } from "../lib/crypto";
import { INSTAGRAM_WINDOW_CLOSED_MESSAGE } from "../lib/instagram";
import { isWithinServiceWindow } from "../lib/whatsapp";
import { exchangeInstagramCode, fetchInstagramAccount, sendInstagramMessage } from "./instagramApi";

function instagramConfigId(): string | null {
  return process.env.META_IG_CONFIG_ID?.trim() || process.env.META_APP_CONFIG_ID?.trim() || null;
}

function missingConnectConfig(): string[] {
  const required = ["META_APP_ID", "META_APP_SECRET", "META_VERIFY_TOKEN", "ENCRYPTION_KEY"];
  const missing = required.filter((name) => !process.env[name]?.trim());
  if (!instagramConfigId()) missing.push("META_IG_CONFIG_ID");
  return missing;
}

export const overview = query({
  args: { botId: v.id("bots") },
  handler: async (ctx, args) => {
    const { bot, membership } = await requireBotAccess(ctx, args.botId, "viewer");
    const channel = (
      await ctx.db
        .query("channels")
        .withIndex("by_bot", (q) => q.eq("botId", args.botId))
        .collect()
    ).find((row) => row.kind === "instagram");
    const recent = await ctx.db
      .query("conversations")
      .withIndex("by_workspace_lastMessage", (q) => q.eq("workspaceId", bot.workspaceId))
      .order("desc")
      .take(50);
    const lastConversation = recent.find(
      (row) => row.botId === args.botId && row.channel === "instagram",
    );
    const missing = missingConnectConfig();
    return {
      role: membership.role,
      channel: channel
        ? {
            status: channel.status,
            displayName: channel.displayName ?? null,
            accountId: channel.externalAccountId || null,
            error: channel.error ?? null,
          }
        : null,
      lastActivityAt: lastConversation?.lastMessageAt ?? null,
      configured: missing.length === 0,
      missing,
      appId: process.env.META_APP_ID ?? null,
      configId: instagramConfigId(),
    };
  },
});

export const connect = action({
  args: { botId: v.id("bots"), code: v.string() },
  handler: async (
    ctx,
    args,
  ): Promise<{ channelId: string; displayName: string; accountId: string }> => {
    const userId = await getAuthUserId(ctx);
    if (!userId) throw new Error("Sign in to continue.");
    const code = args.code.trim();
    if (!code) throw new Error("Instagram did not return an authorization code. Try again.");
    const prepared: { botId: Id<"bots">; workspaceId: Id<"workspaces"> } = await ctx.runQuery(
      internal.channels.instagramInternal.prepareConnect,
      { botId: args.botId, userId },
    );
    const missing = missingConnectConfig();
    if (missing.length > 0) {
      throw new Error(
        `Instagram is not configured: set ${missing.join(", ")} in the Convex deployment environment.`,
      );
    }
    const channelId: Id<"channels"> = await ctx.runMutation(
      internal.channels.instagramInternal.markConnectPending,
      { botId: args.botId },
    );
    try {
      const token = await exchangeInstagramCode({
        appId: process.env.META_APP_ID!,
        appSecret: process.env.META_APP_SECRET!,
        code,
      });
      const account = await fetchInstagramAccount({ accessToken: token });
      const displayName = account.username
        ? `@${account.username}`
        : `Instagram ${account.accountId}`;
      const encrypted = await encrypt(token);
      await ctx.runMutation(internal.channels.instagramInternal.finalizeConnect, {
        botId: prepared.botId,
        workspaceId: prepared.workspaceId,
        channelId,
        userId,
        accountId: account.accountId,
        displayName,
        ciphertext: encrypted.ciphertext,
        iv: encrypted.iv,
      });
      return { channelId, displayName, accountId: account.accountId };
    } catch (error) {
      const message =
        error instanceof Error ? error.message : "Instagram could not connect. Try again.";
      await ctx.runMutation(internal.channels.instagramInternal.recordConnectError, {
        botId: args.botId,
        message,
      });
      throw new Error(message);
    }
  },
});

export const disconnect = mutation({
  args: { botId: v.id("bots") },
  handler: async (ctx, args): Promise<{ disconnected: boolean }> => {
    const { bot, membership } = await requireBotAccess(ctx, args.botId, "editor");
    const channel = (
      await ctx.db
        .query("channels")
        .withIndex("by_bot", (q) => q.eq("botId", args.botId))
        .collect()
    ).find((row) => row.kind === "instagram");
    if (!channel) return { disconnected: false };
    await ctx.db.patch(channel._id, { status: "disconnected", error: undefined });
    const secrets = await ctx.db
      .query("channelSecrets")
      .withIndex("by_owner", (q) =>
        q.eq("workspaceId", bot.workspaceId).eq("ownerRef", channel._id),
      )
      .collect();
    for (const row of secrets) await ctx.db.delete(row._id);
    await ctx.db.insert("activity", {
      workspaceId: bot.workspaceId,
      botId: bot._id,
      actor: "owner",
      actorUserId: membership.userId,
      action: "channel.disconnected",
      targetType: "channel",
      targetId: channel._id,
      summary: "Disconnected Instagram",
    });
    return { disconnected: true };
  },
});

type SendContext = {
  conversationId: string;
  botId: string;
  workspaceId: string;
  channelId: string;
  accountId: string;
  to: string;
  lastCustomerMessageAt: number | null;
  secret: { ciphertext: string; iv: string };
};

async function decryptToken(secret: { ciphertext: string; iv: string }): Promise<string> {
  try {
    return await decrypt(secret);
  } catch {
    throw new Error(
      "Instagram is not configured: set ENCRYPTION_KEY in the Convex deployment environment.",
    );
  }
}

export const sendMessage = action({
  args: { conversationId: v.id("conversations"), text: v.string() },
  handler: async (ctx, args): Promise<{ messageId: string; channelMessageId: string }> => {
    const userId = await getAuthUserId(ctx);
    if (!userId) throw new Error("Sign in to continue.");
    const text = args.text.trim();
    if (!text) throw new Error("Write a reply first.");
    if (text.length > 1000) throw new Error("Keep the Instagram message under 1000 characters.");

    const context: SendContext = await ctx.runQuery(
      internal.channels.instagramInternal.getSendContext,
      { conversationId: args.conversationId, userId },
    );
    if (!isWithinServiceWindow(context.lastCustomerMessageAt)) {
      throw new Error(INSTAGRAM_WINDOW_CLOSED_MESSAGE);
    }
    const accessToken = await decryptToken(context.secret);
    const result = await sendInstagramMessage({
      accountId: context.accountId,
      accessToken,
      to: context.to,
      text,
    });
    const messageId: string = await ctx.runMutation(
      internal.channels.instagramInternal.recordOutbound,
      {
        conversationId: args.conversationId,
        botId: context.botId as never,
        role: "owner",
        content: text,
        channelMessageId: result.messageId,
      },
    );
    return { messageId, channelMessageId: result.messageId };
  },
});
