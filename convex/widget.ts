import { v } from "convex/values";
import { action, mutation, query } from "./_generated/server";
import { internal } from "./_generated/api";
import type { Id } from "./_generated/dataModel";
import { escalationMessage } from "./lib/answerCore";
import { rateLimiter } from "./lib/ratelimit";
import { MAX_AUDIO_BYTES, MAX_AUDIO_SECONDS, isAllowedAudioMime, normalizeAudioMime, transcribeAudio, transcriptionConfigured } from "./lib/transcribe";

export const send = action({
  args: { token: v.string(), text: v.string() },
  handler: async (ctx, args): Promise<{ ok: boolean; error?: string; decision?: string }> => {
    const token = args.token.trim();
    if (!token) return { ok: false, error: "Reload the page and try again." };
    const session = await ctx.runQuery(internal.widgetInternal.sessionForToken, { token });
    if (!session) return { ok: false, error: "Your chat expired. Refresh the page to start again." };
    if (session.botStatus !== "live") return { ok: false, error: "This assistant is not available right now." };
    const text = args.text.trim();
    if (!text) return { ok: false, error: "Type a message first." };
    if (text.length > 2000) return { ok: false, error: "Keep your message under 2000 characters." };

    const perToken = await rateLimiter.limit(ctx, "widgetSend", { key: token });
    if (!perToken.ok) return { ok: false, error: "You are sending messages too fast. Wait a moment and try again." };
    const perBot = await rateLimiter.limit(ctx, "widgetSendByBot", { key: session.botId });
    if (!perBot.ok) return { ok: false, error: "This chat is busy. Try again in a moment." };

    let prepared: { mode: "answer" | "paused"; workspaceId: Id<"workspaces"> };
    try {
      prepared = await ctx.runMutation(internal.widgetInternal.prepareTurn, {
        conversationId: session.conversationId,
        botId: session.botId,
        text,
      });
    } catch {
      return { ok: false, error: "Your chat expired. Refresh the page to start again." };
    }
    if (prepared.mode === "paused") return { ok: true, decision: "owner" };

    try {
      const result = await ctx.runAction(internal.answer.respond, {
        botId: session.botId,
        question: text,
        conversationId: session.conversationId,
      });
      return { ok: true, decision: result.decision };
    } catch {
      const fallback = escalationMessage("en");
      await ctx.runMutation(internal.widgetInternal.markHandoff, {
        conversationId: session.conversationId,
        message: fallback,
      });
      await ctx.runMutation(internal.unanswered.record, {
        botId: session.botId,
        workspaceId: prepared.workspaceId,
        conversationId: session.conversationId,
        question: text,
      });
      try {
        await ctx.runAction(internal.ownerAlerts.notifyHandoff, {
          workspaceId: prepared.workspaceId,
          botId: session.botId,
          conversationId: session.conversationId,
          question: text,
        });
      } catch {
        // Alerts are best-effort; keep the in-app notification if external channels fail.
        await ctx.runMutation(internal.answerInternal.notifyOwners, {
          workspaceId: prepared.workspaceId,
          type: "handoff",
          title: "A customer needs your answer",
          body: text.slice(0, 120),
          href: `/app/inbox/${session.conversationId}`,
        });
      }
      return { ok: true, decision: "escalated" };
    }
  },
});

export const createVoiceUpload = mutation({
  args: { token: v.string() },
  handler: async (ctx, args): Promise<{ uploadUrl?: string; error?: string }> => {
    const token = args.token.trim();
    if (!token) return { error: "Reload the page and try again." };
    const session = await ctx.db
      .query("widgetSessions")
      .withIndex("by_token", (q) => q.eq("token", token))
      .unique();
    if (!session || session.expiresAt < Date.now()) return { error: "Your chat expired. Refresh the page to start again." };
    const bot = await ctx.db.get(session.botId);
    if (!bot) return { error: "This assistant is not available right now." };
    if (bot.status !== "live") return { error: "This assistant is not available right now." };
    return { uploadUrl: await ctx.storage.generateUploadUrl() };
  },
});

export const sendVoice = action({
  args: { token: v.string(), storageId: v.id("_storage"), durationMs: v.optional(v.number()) },
  handler: async (
    ctx,
    args,
  ): Promise<{ ok: boolean; error?: string; decision?: string; transcript?: string | null }> => {
    const token = args.token.trim();
    if (!token) return { ok: false, error: "Reload the page and try again." };
    const session = await ctx.runQuery(internal.widgetInternal.sessionForToken, { token });
    if (!session) return { ok: false, error: "Your chat expired. Refresh the page to start again." };
    if (session.botStatus !== "live") return { ok: false, error: "This assistant is not available right now." };
    if (args.durationMs !== undefined) {
      if (!Number.isFinite(args.durationMs) || args.durationMs <= 0) {
        return { ok: false, error: "That recording was not valid. Try again." };
      }
      if (args.durationMs > MAX_AUDIO_SECONDS * 1000) {
        return { ok: false, error: `Keep voice notes under ${MAX_AUDIO_SECONDS} seconds.` };
      }
    }

    const perToken = await rateLimiter.limit(ctx, "widgetSend", { key: token });
    if (!perToken.ok) return { ok: false, error: "You are sending messages too fast. Wait a moment and try again." };
    const perBot = await rateLimiter.limit(ctx, "widgetSendByBot", { key: session.botId });
    if (!perBot.ok) return { ok: false, error: "This chat is busy. Try again in a moment." };

    const blob = await ctx.storage.get(args.storageId);
    if (!blob) return { ok: false, error: "That recording was not found. Try again." };
    if (blob.size === 0) return { ok: false, error: "That recording was empty. Try again." };
    if (blob.size > MAX_AUDIO_BYTES) return { ok: false, error: "Keep voice notes under 5 MB." };
    const mime = normalizeAudioMime(blob.type);
    if (!isAllowedAudioMime(mime)) return { ok: false, error: "That file is not a supported voice recording." };

    let transcript: string | null = null;
    if (transcriptionConfigured()) {
      try {
        const text = await transcribeAudio({ audio: blob, mime });
        transcript = text.trim() ? text.trim() : null;
      } catch {
        transcript = null;
      }
    }
    const fallbackText = "[Customer sent a voice note]";
    const question = transcript ?? fallbackText;

    let prepared: { mode: "answer" | "paused"; workspaceId: Id<"workspaces"> };
    try {
      prepared = await ctx.runMutation(internal.widgetInternal.prepareTurn, {
        conversationId: session.conversationId,
        botId: session.botId,
        text: question,
        audioStorageId: args.storageId,
      });
    } catch {
      return { ok: false, error: "Your chat expired. Refresh the page to start again." };
    }
    if (prepared.mode === "paused") return { ok: true, decision: "owner", transcript };

    if (!transcript) {
      // Voice notes without a transcript escalate plainly so the team can listen and reply.
      const fallback = escalationMessage("en");
      await ctx.runMutation(internal.widgetInternal.markHandoff, {
        conversationId: session.conversationId,
        message: fallback,
      });
      await ctx.runMutation(internal.unanswered.record, {
        botId: session.botId,
        workspaceId: prepared.workspaceId,
        conversationId: session.conversationId,
        question: fallbackText,
      });
      try {
        await ctx.runAction(internal.ownerAlerts.notifyHandoff, {
          workspaceId: prepared.workspaceId,
          botId: session.botId,
          conversationId: session.conversationId,
          question: fallbackText,
        });
      } catch {
        await ctx.runMutation(internal.answerInternal.notifyOwners, {
          workspaceId: prepared.workspaceId,
          type: "handoff",
          title: "A customer needs your answer",
          body: fallbackText,
          href: `/app/inbox/${session.conversationId}`,
        });
      }
      return { ok: true, decision: "escalated", transcript: null };
    }

    try {
      const result = await ctx.runAction(internal.answer.respond, {
        botId: session.botId,
        question: transcript,
        conversationId: session.conversationId,
      });
      return { ok: true, decision: result.decision, transcript };
    } catch {
      const fallback = escalationMessage("en");
      await ctx.runMutation(internal.widgetInternal.markHandoff, {
        conversationId: session.conversationId,
        message: fallback,
      });
      await ctx.runMutation(internal.unanswered.record, {
        botId: session.botId,
        workspaceId: prepared.workspaceId,
        conversationId: session.conversationId,
        question: transcript,
      });
      await ctx.runMutation(internal.answerInternal.notifyOwners, {
        workspaceId: prepared.workspaceId,
        type: "handoff",
        title: "A customer needs your answer",
        body: transcript.slice(0, 120),
        href: `/app/inbox/${session.conversationId}`,
      });
      return { ok: true, decision: "escalated", transcript };
    }
  },
});

export const history = query({
  args: { token: v.string() },
  handler: async (ctx, args) => {
    const session = await ctx.db
      .query("widgetSessions")
      .withIndex("by_token", (q) => q.eq("token", args.token))
      .unique();
    if (!session || session.expiresAt < Date.now()) return null;
    const bot = await ctx.db.get(session.botId);
    const conversation = await ctx.db.get(session.conversationId);
    if (!bot || !conversation) return null;
    const showSources = bot.widget.showSources !== false;
    const rows = await ctx.db
      .query("messages")
      .withIndex("by_conversation", (q) => q.eq("conversationId", conversation._id))
      .order("asc")
      .collect();
    const messages = [];
    for (const row of rows) {
      if (row.role === "system") continue;
      const sources: Array<{ _id: string; statement: string }> = [];
      if (showSources && row.role === "bot") {
        for (const factId of row.factIds ?? []) {
          const fact = await ctx.db.get(factId);
          if (fact && fact.status === "confirmed") {
            sources.push({ _id: fact._id, statement: fact.statement });
          }
        }
      }
      const audioUrl = row.audioStorageId ? await ctx.storage.getUrl(row.audioStorageId) : null;
      messages.push({
        _id: row._id,
        role: row.role,
        content: row.content,
        streaming: row.streaming ?? false,
        audioUrl,
        sources,
        _creationTime: row._creationTime,
      });
    }
    const logoUrl = bot.widget.logoStorageId ? await ctx.storage.getUrl(bot.widget.logoStorageId) : null;
    const workspace = await ctx.db.get(bot.workspaceId);
    const brand = workspace?.branding;
    const branding = brand
      ? {
          name: brand.name,
          accent: brand.accent ?? null,
          logoUrl: brand.logoStorageId ? await ctx.storage.getUrl(brand.logoStorageId) : null,
          customDomain: brand.customDomain ?? null,
        }
      : null;
    return {
      conversation: {
        status: conversation.status,
        visitor: conversation.visitor,
      },
      config: {
        botName: bot.name,
        accent: bot.widget.accent,
        position: bot.widget.position,
        greeting: bot.personality.greeting ?? `Hi, welcome to ${bot.name}. Ask me anything.`,
        showSources,
        logoUrl,
        branding,
      },
      messages,
    };
  },
});

export const captureContact = mutation({
  args: {
    token: v.string(),
    name: v.optional(v.string()),
    phone: v.optional(v.string()),
    email: v.optional(v.string()),
  },
  handler: async (ctx, args): Promise<{ ok: boolean; error?: string }> => {
    const session = await ctx.db
      .query("widgetSessions")
      .withIndex("by_token", (q) => q.eq("token", args.token))
      .unique();
    if (!session || session.expiresAt < Date.now()) return { ok: false, error: "Your chat expired. Refresh the page." };
    const conversation = await ctx.db.get(session.conversationId);
    if (!conversation) return { ok: false, error: "Your chat expired. Refresh the page." };
    const name = args.name?.trim().slice(0, 80) || undefined;
    const phone = args.phone?.trim().slice(0, 40) || undefined;
    const email = args.email?.trim().slice(0, 120) || undefined;
    if (!phone && !email) return { ok: false, error: "Add a phone number or an email so the team can reply." };
    if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return { ok: false, error: "Enter a valid email address." };
    const visitor = {
      ...conversation.visitor,
      ...(name ? { name } : {}),
      ...(phone ? { phone } : {}),
      ...(email ? { email } : {}),
      label: name || conversation.visitor.label,
    };
    await ctx.db.patch(conversation._id, { visitor });
    const existingLead = await ctx.db
      .query("leads")
      .withIndex("by_bot", (q) => q.eq("botId", conversation.botId))
      .collect();
    const lead = existingLead.find((row) => row.conversationId === conversation._id);
    const leadFields = {
      ...(name ? { name } : {}),
      ...(phone ? { phone } : {}),
      ...(email ? { email } : {}),
    };
    if (lead) {
      await ctx.db.patch(lead._id, leadFields);
    } else {
      await ctx.db.insert("leads", {
        botId: conversation.botId,
        workspaceId: conversation.workspaceId,
        conversationId: conversation._id,
        ...leadFields,
      });
    }
    return { ok: true };
  },
});

export const heartbeat = mutation({
  args: { publicKey: v.string(), domain: v.string() },
  handler: async (ctx, args) => {
    const bot = await ctx.db
      .query("bots")
      .withIndex("by_publicKey", (q) => q.eq("publicKey", args.publicKey))
      .unique();
    if (!bot) return { ok: false };
    const domain = args.domain
      .trim()
      .toLowerCase()
      .replace(/^https?:\/\//, "")
      .replace(/\/.*$/, "")
      .replace(/^www\./, "")
      .slice(0, 200) || "unknown";
    await ctx.db.patch(bot._id, {
      widget: { ...bot.widget, lastSeenAt: Date.now(), lastSeenDomain: domain },
    });
    return { ok: true };
  },
});
