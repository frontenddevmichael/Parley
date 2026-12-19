import { v } from "convex/values";
import { query } from "./_generated/server";
import { requireBotAccess } from "./lib/authz";

export const overview = query({
  args: { botId: v.id("bots") },
  handler: async (ctx, args) => {
    const { bot, membership } = await requireBotAccess(ctx, args.botId, "viewer");
    const sources = await ctx.db
      .query("sources")
      .withIndex("by_bot", (q) => q.eq("botId", args.botId))
      .collect();
    const sourceById = new Map(sources.map((s) => [s._id, s]));
    const confirmed = await ctx.db
      .query("facts")
      .withIndex("by_bot_status", (q) => q.eq("botId", args.botId).eq("status", "confirmed"))
      .collect();
    const pending = await ctx.db
      .query("facts")
      .withIndex("by_bot_status", (q) => q.eq("botId", args.botId).eq("status", "pending"))
      .collect();
    const conflicts = await ctx.db
      .query("conflicts")
      .withIndex("by_bot_status", (q) => q.eq("botId", args.botId).eq("status", "open"))
      .collect();
    const activity = await ctx.db
      .query("activity")
      .withIndex("by_bot", (q) => q.eq("botId", args.botId))
      .order("desc")
      .take(8);

    const groups = { website: 0, documents: 0, interview: 0, learned: 0 };
    const sourceCounts = { website: 0, documents: 0, interview: 0, learned: 0 };
    for (const source of sources) {
      sourceCounts[source.group] += 1;
    }
    for (const fact of confirmed) {
      if (fact.origin === "interview") groups.interview += 1;
      else if (fact.origin === "learned") groups.learned += 1;
      else if (fact.sourceId) {
        const source = sourceById.get(fact.sourceId);
        if (source) groups[source.group] += 1;
      } else {
        groups.documents += 1;
      }
    }
    let lastSyncedAt: number | undefined;
    for (const source of sources) {
      if (source.lastSyncedAt && (!lastSyncedAt || source.lastSyncedAt > lastSyncedAt)) {
        lastSyncedAt = source.lastSyncedAt;
      }
    }

    const pendingBySource = new Map<string, number>();
    for (const fact of pending) {
      if (fact.sourceId) pendingBySource.set(fact.sourceId, (pendingBySource.get(fact.sourceId) ?? 0) + 1);
    }
    const conflictBySource = new Map<string, number>();
    for (const conflict of conflicts) {
      const fact = await ctx.db.get(conflict.factAId);
      if (fact?.sourceId) conflictBySource.set(fact.sourceId, (conflictBySource.get(fact.sourceId) ?? 0) + 1);
    }

    return {
      role: membership.role,
      botName: bot.name,
      botStatus: bot.status,
      counts: {
        website: groups.website,
        documents: groups.documents,
        interview: groups.interview,
        learned: groups.learned,
        conflicts: conflicts.length,
        pending: pending.length,
        reviewQueue: pending.length + conflicts.length,
        confirmed: confirmed.length,
      },
      sourceCounts,
      sourceCount: sources.length,
      failedSources: sources.filter((s) => s.status === "failed").length,
      lastSyncedAt,
      activity: activity.map((row) => ({
        _id: row._id,
        actor: row.actor,
        action: row.action,
        summary: row.summary,
        targetType: row.targetType,
        targetId: row.targetId,
        _creationTime: row._creationTime,
      })),
      pendingBySource: Array.from(pendingBySource.entries()).map(([sourceId, count]) => ({ sourceId, count })),
      conflictBySource: Array.from(conflictBySource.entries()).map(([sourceId, count]) => ({ sourceId, count })),
    };
  },
});
