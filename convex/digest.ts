import { v } from "convex/values";
import { internalAction, internalMutation, query } from "./_generated/server";
import { internal } from "./_generated/api";
import { requireMember } from "./lib/authz";
import { complete, AiNotConfiguredError, hasChatProviderKey } from "./lib/ai";
import { weekStartFor } from "./insights";

function stripCodeFence(value: string): string {
  const trimmed = value.trim();
  const fence = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
  return fence ? fence[1].trim() : trimmed;
}

function previousWeekStart(timeZone: string): string {
  const day = 24 * 60 * 60 * 1000;
  return weekStartFor(Date.now() - 7 * day, timeZone);
}

export const latest = query({
  args: { workspaceId: v.id("workspaces"), limit: v.optional(v.number()) },
  handler: async (ctx, args) => {
    await requireMember(ctx, args.workspaceId, "viewer");
    const limit = Math.min(Math.max(args.limit ?? 5, 1), 20);
    const rows = await ctx.db
      .query("digests")
      .withIndex("by_workspace_week", (q) => q.eq("workspaceId", args.workspaceId))
      .order("desc")
      .take(limit);
    const digests = rows.map((row) => ({
      _id: row._id,
      botId: row.botId,
      weekStart: row.weekStart,
      summary: row.summary,
      stats: row.stats,
      sentAt: row.sentAt ?? null,
      createdAt: row._creationTime,
    }));
    return { latest: digests[0] ?? null, previous: digests.slice(1) };
  },
});

export const saveDigest = internalMutation({
  args: {
    workspaceId: v.id("workspaces"),
    botId: v.id("bots"),
    weekStart: v.string(),
    summary: v.string(),
    stats: v.any(),
    emailed: v.optional(v.boolean()),
  },
  handler: async (ctx, args) => {
    const existing = await ctx.db
      .query("digests")
      .withIndex("by_workspace_week", (q) => q.eq("workspaceId", args.workspaceId).eq("weekStart", args.weekStart))
      .first();
    const row = {
      workspaceId: args.workspaceId,
      botId: args.botId,
      weekStart: args.weekStart,
      summary: args.summary,
      stats: args.stats,
      ...(args.emailed ? { sentAt: Date.now() } : {}),
    };
    if (existing) {
      await ctx.db.patch(existing._id, row);
      return existing._id;
    }
    return await ctx.db.insert("digests", row);
  },
});

export const generateWeekly = internalAction({
  args: { workspaceId: v.optional(v.id("workspaces")), weekStart: v.optional(v.string()) },
  handler: async (ctx, args): Promise<{ workspaces: number; errors: string[] }> => {
    let workspaces: Array<{ _id: string; name: string; timezone: string }>;
    if (args.workspaceId) {
      const one = await ctx.runQuery(internal.assistantInternal.workspaceBasic, { workspaceId: args.workspaceId });
      workspaces = one ? [one] : [];
    } else {
      workspaces = await ctx.runQuery(internal.assistantInternal.allWorkspaces, {});
    }
    const errors: string[] = [];
    let count = 0;
    for (const workspace of workspaces) {
      try {
        const botId: string | null = await ctx.runQuery(internal.assistantInternal.firstBotId, {
          workspaceId: workspace._id as never,
        });
        if (!botId) continue;
        const weekStart = args.weekStart ?? previousWeekStart(workspace.timezone);
        const stats = await ctx.runQuery(internal.insights.weekStats, {
          workspaceId: workspace._id as never,
          weekStart,
        });
        const model = process.env.EXTRACT_MODEL;
        if (!hasChatProviderKey() || !model) throw new AiNotConfiguredError("ANTHROPIC_API_KEY or OPENROUTER_API_KEY");
        const topQuestions = (stats.topQuestions ?? [])
          .map((q: { question: string; answered: number; unanswered: number }) => ({
            question: q.question,
            answered: q.answered,
            unanswered: q.unanswered,
          }));
        const prompt =
          "Structured weekly stats for a small business assistant (data only):\n" +
          JSON.stringify({
            business: workspace.name,
            weekStart,
            conversations: stats.conversations,
            resolvedByBot: stats.resolvedByBot,
            resolutionRate: stats.resolutionRate,
            handoffs: stats.handoffs,
            unansweredOpen: stats.unansweredOpen,
            estRecoveredKobo: stats.estRecoveredKobo,
            estMissedKobo: stats.estMissedKobo,
            recoveredCount: stats.recoveredCount,
            missedCount: stats.missedCount,
            topQuestions,
          });
        let parsed: { summary?: string; suggestedAction?: string } | null = null;
        for (let attempt = 0; attempt < 2 && !parsed; attempt++) {
          const result = await complete({
            model,
            maxTokens: 500,
            system:
              "Write a short weekly digest for a business owner in plain English, using only the numbers in the provided stats. " +
              "Never invent numbers. Mention one concrete next step based on unanswered questions or top questions. " +
              'Reply with JSON only: {"summary": string, "suggestedAction": string}. Keep summary under 90 words.',
            prompt,
          });
          try {
            const raw = JSON.parse(stripCodeFence(result.text)) as { summary?: string; suggestedAction?: string };
            if (typeof raw.summary === "string" && raw.summary.trim()) parsed = raw;
          } catch {
            parsed = null;
          }
        }
        if (!parsed?.summary) throw new Error("The model did not return a valid digest.");
        const summary = `${parsed.summary.trim()}${parsed.suggestedAction ? ` Next step: ${parsed.suggestedAction.trim()}` : ""}`;
        const fullStats = { ...stats, suggestedAction: parsed.suggestedAction ?? null };

        let emailed = false;
        const apiKey = process.env.RESEND_API_KEY;
        const siteUrl = process.env.SITE_URL;
        if (apiKey && siteUrl) {
          const recipients: Array<{ email: string; name: string | null }> = await ctx.runQuery(
            internal.handoffEmailInternal.ownerRecipients,
            { workspaceId: workspace._id as never },
          );
          if (recipients.length > 0) {
            const from = process.env.NOTIFY_FROM_EMAIL ?? "Parley <notifications@parley.app>";
            const link = `${siteUrl.replace(/\/$/, "")}/app/insights`;
            const response = await fetch("https://api.resend.com/emails", {
              method: "POST",
              headers: { "content-type": "application/json", authorization: `Bearer ${apiKey}` },
              body: JSON.stringify({
                from,
                to: recipients.map((r) => r.email),
                subject: `Your Parley weekly digest for ${workspace.name}`,
                html: `<p>${summary.replace(/&/g, "&amp;").replace(/</g, "&lt;")}</p><p><a href="${link}">Open Insights in Parley</a></p>`,
              }),
            });
            emailed = response.ok;
          }
        }
        await ctx.runMutation(internal.digest.saveDigest, {
          workspaceId: workspace._id as never,
          botId: botId as never,
          weekStart,
          summary,
          stats: fullStats,
          emailed,
        });
        await ctx.runMutation(internal.answerInternal.notifyOwners, {
          workspaceId: workspace._id as never,
          type: "digest",
          title: "Your weekly digest is ready",
          body: summary.slice(0, 140),
          href: "/app/insights",
        });
        await ctx.runMutation(internal.activity.log, {
          workspaceId: workspace._id as never,
          botId: botId as never,
          actor: "parley",
          action: "digest.created",
          targetType: "digest",
          targetId: weekStart,
          summary: `Weekly digest for the week of ${weekStart}`,
        });
        count += 1;
      } catch (error) {
        errors.push(`${workspace.name}: ${error instanceof Error ? error.message.slice(0, 160) : "Digest failed"}`);
      }
    }
    return { workspaces: count, errors };
  },
});

export const sendWeekly = internalAction({
  args: { workspaceId: v.optional(v.id("workspaces")), weekStart: v.optional(v.string()) },
  handler: async (ctx, args): Promise<{ workspaces: number; errors: string[] }> => {
    return await ctx.runAction(internal.digest.generateWeekly, args);
  },
});
