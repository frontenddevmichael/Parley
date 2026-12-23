import { v } from "convex/values";
import { paginationOptsValidator } from "convex/server";
import { mutation, query } from "./_generated/server";
import { internal } from "./_generated/api";
import type { Id } from "./_generated/dataModel";
import { requireBotAccess, requireMember } from "./lib/authz";
import { WHATSAPP_WINDOW_CLOSED_MESSAGE, WHATSAPP_WINDOW_MS, isWithinServiceWindow } from "./lib/whatsapp";
import { INSTAGRAM_WINDOW_CLOSED_MESSAGE } from "./lib/instagram";

const filterValidator = v.union(v.literal("all"), v.literal("needs"), v.literal("open"), v.literal("resolved"));

export const list = query({
  args: {
    workspaceId: v.id("workspaces"),
    filter: v.optional(filterValidator),
    channel: v.optional(v.union(v.literal("widget"), v.literal("whatsapp"), v.literal("instagram"), v.literal("sandbox"))),
    search: v.optional(v.string()),
    paginationOpts: paginationOptsValidator,
  },
  handler: async (ctx, args) => {
    await requireMember(ctx, args.workspaceId, "viewer");
    const filter = args.filter ?? "all";
    const result =
      filter === "needs"
        ? await ctx.db
            .query("conversations")
            .withIndex("by_workspace_status", (q) =>
              q.eq("workspaceId", args.workspaceId).eq("status", "handoff"),
            )
            .order("desc")
            .paginate(args.paginationOpts)
        : filter === "open"
          ? await ctx.db
              .query("conversations")
              .withIndex("by_workspace_lastMessage", (q) => q.eq("workspaceId", args.workspaceId))
              .order("desc")
              .paginate(args.paginationOpts)
          : filter === "resolved"
            ? await ctx.db
                .query("conversations")
                .withIndex("by_workspace_status", (q) =>
                  q.eq("workspaceId", args.workspaceId).eq("status", "resolved"),
                )
                .order("desc")
                .paginate(args.paginationOpts)
            : await ctx.db
                .query("conversations")
                .withIndex("by_workspace_lastMessage", (q) => q.eq("workspaceId", args.workspaceId))
                .order("desc")
                .paginate(args.paginationOpts);

    const search = args.search?.trim().toLowerCase() ?? "";
    const items = [];
    for (const row of result.page) {
      if (row.channel === "sandbox") continue;
      if (filter === "open" && row.status !== "open" && row.status !== "owner") continue;
      if (args.channel && row.channel !== args.channel) continue;
      if (search) {
        const hay = `${row.visitor.label} ${row.visitor.name ?? ""} ${row.visitor.phone ?? ""} ${row.visitor.email ?? ""} ${row.lastMessagePreview}`.toLowerCase();
        if (!hay.includes(search)) continue;
      }
      const bot = await ctx.db.get(row.botId);
      items.push({
        _id: row._id,
        botId: row.botId,
        botName: bot?.name ?? "Assistant",
        channel: row.channel,
        visitor: row.visitor,
        status: row.status,
        resolvedByBot: row.resolvedByBot,
        persona: row.persona ?? null,
        language: row.language ?? null,
        intent: row.intent ?? null,
        lastMessageAt: row.lastMessageAt,
        lastMessagePreview: row.lastMessagePreview,
        unreadForOwner: row.unreadForOwner,
      });
    }
    return { ...result, page: items };
  },
});

export const needsCount = query({
  args: { workspaceId: v.id("workspaces") },
  handler: async (ctx, args) => {
    await requireMember(ctx, args.workspaceId, "viewer");
    const rows = await ctx.db
      .query("conversations")
      .withIndex("by_workspace_status", (q) => q.eq("workspaceId", args.workspaceId).eq("status", "handoff"))
      .collect();
    return rows.filter((row) => row.channel !== "sandbox").length;
  },
});

/** Exact folder counts for the inbox tabs, using the same rules as `list`. */
export const folderCounts = query({
  args: { workspaceId: v.id("workspaces") },
  handler: async (ctx, args) => {
    await requireMember(ctx, args.workspaceId, "viewer");
    const rows = await ctx.db
      .query("conversations")
      .withIndex("by_workspace_lastMessage", (q) => q.eq("workspaceId", args.workspaceId))
      .collect();
    const buckets = {
      all: { count: 0, unread: 0 },
      needs: { count: 0, unread: 0 },
      open: { count: 0, unread: 0 },
      resolved: { count: 0, unread: 0 },
    };
    for (const row of rows) {
      if (row.channel === "sandbox") continue;
      const key = row.status === "handoff" ? "needs" : row.status === "resolved" ? "resolved" : "open";
      buckets.all.count += 1;
      buckets[key].count += 1;
      if (row.unreadForOwner > 0) {
        buckets.all.unread += 1;
        buckets[key].unread += 1;
      }
    }
    return buckets;
  },
});

export const get = query({
  args: { conversationId: v.id("conversations") },
  handler: async (ctx, args) => {
    const conversation = await ctx.db.get(args.conversationId);
    if (!conversation) return null;
    const { bot, membership } = await requireBotAccess(ctx, conversation.botId, "viewer");
    const lead = (
      await ctx.db
        .query("leads")
        .withIndex("by_bot", (q) => q.eq("botId", conversation.botId))
        .collect()
    ).find((row) => row.conversationId === conversation._id);
    let whatsapp: { connected: boolean; windowClosesAt: number | null } | null = null;
    let instagram: { connected: boolean; windowClosesAt: number | null } | null = null;
    if (conversation.channel === "whatsapp" || conversation.channel === "instagram") {
      const kind = conversation.channel;
      const channel = (
        await ctx.db
          .query("channels")
          .withIndex("by_bot", (q) => q.eq("botId", conversation.botId))
          .collect()
      ).find((row) => row.kind === kind);
      const last = conversation.lastCustomerMessageAt ?? null;
      const state = {
        connected: channel?.status === "connected",
        windowClosesAt: last ? last + WHATSAPP_WINDOW_MS : null,
      };
      if (kind === "whatsapp") whatsapp = state;
      else instagram = state;
    }
    return {
      conversation: {
        _id: conversation._id,
        botId: conversation.botId,
        channel: conversation.channel,
        visitor: conversation.visitor,
        status: conversation.status,
        resolvedByBot: conversation.resolvedByBot,
        persona: conversation.persona ?? null,
        language: conversation.language ?? null,
        intent: conversation.intent ?? null,
        lastMessageAt: conversation.lastMessageAt,
        lastMessagePreview: conversation.lastMessagePreview,
        unreadForOwner: conversation.unreadForOwner,
      },
      whatsapp,
      instagram,
      botName: bot.name,
      role: membership.role,
      lead: lead
        ? {
            _id: lead._id,
            name: lead.name ?? null,
            phone: lead.phone ?? null,
            email: lead.email ?? null,
            note: lead.note ?? null,
          }
        : null,
    };
  },
});

export const messages = query({
  args: { conversationId: v.id("conversations") },
  handler: async (ctx, args) => {
    const conversation = await ctx.db.get(args.conversationId);
    if (!conversation) return null;
    await requireBotAccess(ctx, conversation.botId, "viewer");
    const rows = await ctx.db
      .query("messages")
      .withIndex("by_conversation", (q) => q.eq("conversationId", conversation._id))
      .order("asc")
      .collect();
    const out = [];
    for (const row of rows) {
      const facts = [];
      for (const factId of row.factIds ?? []) {
        const fact = await ctx.db.get(factId);
        if (fact) facts.push({ _id: fact._id, statement: fact.statement });
      }
      out.push({
        _id: row._id,
        role: row.role,
        content: row.content,
        streaming: row.streaming ?? false,
        meta: row.meta ?? null,
        facts,
        audioUrl: row.audioStorageId ? await ctx.storage.getUrl(row.audioStorageId) : null,
        createdAt: row._creationTime,
      });
    }
    return out;
  },
});

export const markRead = mutation({
  args: { conversationId: v.id("conversations") },
  handler: async (ctx, args) => {
    const conversation = await ctx.db.get(args.conversationId);
    if (!conversation) throw new Error("Conversation not found.");
    await requireBotAccess(ctx, conversation.botId, "viewer");
    if (conversation.unreadForOwner !== 0) await ctx.db.patch(conversation._id, { unreadForOwner: 0 });
  },
});

export const takeOver = mutation({
  args: { conversationId: v.id("conversations") },
  handler: async (ctx, args) => {
    const conversation = await ctx.db.get(args.conversationId);
    if (!conversation) throw new Error("Conversation not found.");
    const { membership } = await requireBotAccess(ctx, conversation.botId, "editor");
    if (conversation.status === "resolved") throw new Error("Reopen the chat before taking over.");
    await ctx.db.patch(conversation._id, { status: "owner", resolvedByBot: false, unreadForOwner: 0 });
    await ctx.db.insert("messages", {
      conversationId: conversation._id,
      botId: conversation.botId,
      role: "system",
      content: "You took over this chat. Parley is paused.",
    });
    await ctx.db.insert("activity", {
      workspaceId: conversation.workspaceId,
      botId: conversation.botId,
      actor: "owner",
      actorUserId: membership.userId,
      action: "conversation.takeover",
      targetType: "conversation",
      targetId: conversation._id,
      summary: `Took over a chat with ${conversation.visitor.label}`,
    });
  },
});

export const handBack = mutation({
  args: { conversationId: v.id("conversations") },
  handler: async (ctx, args) => {
    const conversation = await ctx.db.get(args.conversationId);
    if (!conversation) throw new Error("Conversation not found.");
    const { membership } = await requireBotAccess(ctx, conversation.botId, "editor");
    if (conversation.status === "resolved") throw new Error("Reopen the chat before handing it back.");
    await ctx.db.patch(conversation._id, { status: "open" });
    await ctx.db.insert("messages", {
      conversationId: conversation._id,
      botId: conversation.botId,
      role: "system",
      content: "Parley is replying again.",
    });
    await ctx.db.insert("activity", {
      workspaceId: conversation.workspaceId,
      botId: conversation.botId,
      actor: "owner",
      actorUserId: membership.userId,
      action: "conversation.handback",
      targetType: "conversation",
      targetId: conversation._id,
      summary: `Handed a chat with ${conversation.visitor.label} back to Parley`,
    });
  },
});

export const resolve = mutation({
  args: { conversationId: v.id("conversations") },
  handler: async (ctx, args) => {
    const conversation = await ctx.db.get(args.conversationId);
    if (!conversation) throw new Error("Conversation not found.");
    const { membership } = await requireBotAccess(ctx, conversation.botId, "editor");
    await ctx.db.patch(conversation._id, {
      status: "resolved",
      unreadForOwner: 0,
    });
    await ctx.db.insert("messages", {
      conversationId: conversation._id,
      botId: conversation.botId,
      role: "system",
      content: "Conversation marked resolved.",
    });
    await ctx.db.insert("activity", {
      workspaceId: conversation.workspaceId,
      botId: conversation.botId,
      actor: "owner",
      actorUserId: membership.userId,
      action: "conversation.resolved",
      targetType: "conversation",
      targetId: conversation._id,
      summary: `Resolved a chat with ${conversation.visitor.label}`,
    });
  },
});

export const ownerReply = mutation({
  args: {
    conversationId: v.id("conversations"),
    content: v.string(),
    remember: v.optional(v.boolean()),
  },
  handler: async (ctx, args): Promise<{ messageId: Id<"messages">; factId?: Id<"facts"> }> => {
    const conversation = await ctx.db.get(args.conversationId);
    if (!conversation) throw new Error("Conversation not found.");
    const { bot, membership } = await requireBotAccess(ctx, conversation.botId, "editor");
    const content = args.content.trim();
    if (!content) throw new Error("Write a reply first.");
    if (content.length > 2000) throw new Error("Keep the reply under 2000 characters.");
    if (conversation.channel === "whatsapp" || conversation.channel === "instagram") {
      const kind = conversation.channel;
      const label = kind === "whatsapp" ? "WhatsApp" : "Instagram";
      const channel = (
        await ctx.db
          .query("channels")
          .withIndex("by_bot", (q) => q.eq("botId", conversation.botId))
          .collect()
      ).find((row) => row.kind === kind);
      if (!channel || channel.status !== "connected") {
        throw new Error(
          channel?.error
            ? `${label} is not connected: ${channel.error}`
            : `${label} is not connected. Connect it on the Channels screen.`,
        );
      }
      const secret = await ctx.db
        .query("channelSecrets")
        .withIndex("by_owner", (q) => q.eq("workspaceId", conversation.workspaceId).eq("ownerRef", channel._id))
        .first();
      if (!secret) throw new Error(`${label} is not connected yet. Connect it on the Channels screen.`);
      if (!isWithinServiceWindow(conversation.lastCustomerMessageAt)) {
        throw new Error(
          kind === "whatsapp" ? WHATSAPP_WINDOW_CLOSED_MESSAGE : INSTAGRAM_WINDOW_CLOSED_MESSAGE,
        );
      }
    }
    const now = Date.now();
    const messageId = await ctx.db.insert("messages", {
      conversationId: conversation._id,
      botId: conversation.botId,
      role: "owner",
      content,
    });
    await ctx.db.patch(conversation._id, {
      status: "owner",
      resolvedByBot: false,
      lastMessageAt: now,
      lastMessagePreview: content.slice(0, 140),
      unreadForOwner: 0,
    });

    if (process.env.VITEST !== "true") {
      if (conversation.channel === "whatsapp") {
        await ctx.scheduler.runAfter(0, internal.channels.whatsappInternal.deliverMessage, {
          conversationId: conversation._id,
          messageId,
        });
      } else if (conversation.channel === "instagram") {
        await ctx.scheduler.runAfter(0, internal.channels.instagramInternal.deliverMessage, {
          conversationId: conversation._id,
          messageId,
        });
      }
    }

    let factId: Id<"facts"> | undefined;
    if (args.remember && conversation.status !== "resolved") {
      let learnedSource = await ctx.db
        .query("sources")
        .withIndex("by_bot_group", (q) => q.eq("botId", bot._id).eq("group", "learned"))
        .first();
      if (!learnedSource) {
        const sourceId = await ctx.db.insert("sources", {
          botId: bot._id,
          workspaceId: bot.workspaceId,
          kind: "learned",
          group: "learned",
          title: "Learned from you",
          status: "ready",
          factCount: 0,
          lastSyncedAt: now,
        });
        learnedSource = await ctx.db.get(sourceId);
      }
      factId = await ctx.db.insert("facts", {
        botId: bot._id,
        workspaceId: bot.workspaceId,
        sourceId: learnedSource?._id,
        category: "other",
        statement: content,
        origin: "learned",
        status: "confirmed",
        confidence: 1,
        confirmedBy: membership.userId,
        confirmedAt: now,
      });
      if (learnedSource) {
        await ctx.db.patch(learnedSource._id, { factCount: (learnedSource.factCount ?? 0) + 1 });
      }
      if (process.env.VITEST !== "true") {
        try {
          await ctx.scheduler.runAfter(0, internal.factEmbed.embedFact, { factId });
        } catch {
          // The fact still works from text search; the embedding fills in when the provider is reachable.
        }
      }
      const openQuestions = await ctx.db
        .query("unansweredQuestions")
        .withIndex("by_bot_status", (q) => q.eq("botId", bot._id).eq("status", "open"))
        .collect();
      for (const question of openQuestions) {
        if (question.conversationId === conversation._id) {
          await ctx.db.patch(question._id, {
            status: "answered",
            answerFactId: factId,
            answeredBy: membership.userId,
          });
        }
      }
      await ctx.db.insert("activity", {
        workspaceId: bot.workspaceId,
        botId: bot._id,
        actor: "owner",
        actorUserId: membership.userId,
        action: "fact.learned",
        targetType: "fact",
        targetId: factId,
        summary: `Saved from a reply: ${content}`,
      });
    }
    return { messageId, factId };
  },
});

export const updateContact = mutation({
  args: {
    conversationId: v.id("conversations"),
    name: v.optional(v.string()),
    phone: v.optional(v.string()),
    email: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const conversation = await ctx.db.get(args.conversationId);
    if (!conversation) throw new Error("Conversation not found.");
    await requireBotAccess(ctx, conversation.botId, "editor");
    const name = args.name?.trim().slice(0, 80) || undefined;
    const phone = args.phone?.trim().slice(0, 40) || undefined;
    const email = args.email?.trim().slice(0, 120) || undefined;
    if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new Error("Enter a valid email address.");
    const visitor = {
      ...conversation.visitor,
      ...(name !== undefined ? { name: name || undefined } : {}),
      ...(phone !== undefined ? { phone: phone || undefined } : {}),
      ...(email !== undefined ? { email: email || undefined } : {}),
      label: name || conversation.visitor.name || conversation.visitor.phone || conversation.visitor.email || "Visitor",
    };
    await ctx.db.patch(conversation._id, { visitor });
    const leads = await ctx.db
      .query("leads")
      .withIndex("by_bot", (q) => q.eq("botId", conversation.botId))
      .collect();
    const lead = leads.find((row) => row.conversationId === conversation._id);
    const fields = {
      ...(name !== undefined ? { name: name || undefined } : {}),
      ...(phone !== undefined ? { phone: phone || undefined } : {}),
      ...(email !== undefined ? { email: email || undefined } : {}),
    };
    if (lead) await ctx.db.patch(lead._id, fields);
    else if (name || phone || email) {
      await ctx.db.insert("leads", {
        botId: conversation.botId,
        workspaceId: conversation.workspaceId,
        conversationId: conversation._id,
        ...fields,
      });
    }
  },
});
