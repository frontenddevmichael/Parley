import { v } from "convex/values";
import { internalMutation, internalQuery, query } from "./_generated/server";
import type { MutationCtx, QueryCtx } from "./_generated/server";
import { requireMember } from "./lib/authz";
import type { Doc, Id } from "./_generated/dataModel";

/** Documented estimate: share of price-check and ready-to-buy chats assumed to convert. */
export const CONVERSION_FACTOR = 0.15;
const REVENUE_INTENTS = new Set(["price_check", "ready_to_buy"]);
const DAY_MS = 24 * 60 * 60 * 1000;
const RANGE_DAYS = v.union(v.literal(7), v.literal(30), v.literal(90));

export function dayKey(ts: number, timeZone: string): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date(ts));
}

function hourIn(ts: number, timeZone: string): number {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone,
    hour: "2-digit",
    hourCycle: "h23",
  }).formatToParts(new Date(ts));
  const hour = parts.find((p) => p.type === "hour")?.value;
  return Number(hour ?? "0") % 24;
}

export function weekStartFor(ts: number, timeZone: string): string {
  const key = dayKey(ts, timeZone);
  const [y, m, d] = key.split("-").map(Number);
  const utc = Date.UTC(y, m - 1, d);
  const weekday = new Date(utc).getUTCDay(); // 0 Sunday .. 6 Saturday
  const offset = weekday === 0 ? -6 : 1 - weekday;
  return new Date(utc + offset * DAY_MS).toISOString().slice(0, 10);
}

type ConversationFact = {
  conversation: Doc<"conversations">;
  messages: Doc<"messages">[];
};

type Loaded = {
  workspace: Doc<"workspaces">;
  bots: Doc<"bots">[];
  conversations: ConversationFact[];
  unansweredOpen: number;
  unansweredPeriod: number;
};

async function loadWorkspace(
  ctx: QueryCtx | MutationCtx,
  workspaceId: Id<"workspaces">,
  days: string[] | null,
  botFilter?: Id<"bots">,
): Promise<Loaded> {
  const workspace = await ctx.db.get(workspaceId);
  if (!workspace) throw new Error("Workspace not found.");
  let bots = await ctx.db
    .query("bots")
    .withIndex("by_workspace", (q) => q.eq("workspaceId", workspaceId))
    .take(100);
  if (botFilter) bots = bots.filter((b) => b._id === botFilter);
  const daySet = days ? new Set(days) : null;
  const earliest = days ? Math.min(...days.map((d) => Date.parse(`${d}T00:00:00Z`))) : null;
  const latest = days ? Math.max(...days.map((d) => Date.parse(`${d}T23:59:59Z`))) : null;
  const all: ConversationFact[] = [];
  for (const bot of bots) {
    const convs = await ctx.db
      .query("conversations")
      .withIndex("by_bot_lastMessage", (q) => q.eq("botId", bot._id))
      .order("desc")
      .take(500);
    for (const conversation of convs) {
      if (conversation.channel === "sandbox") continue;
      if (daySet) {
        const key = dayKey(conversation._creationTime, workspace.timezone);
        if (!daySet.has(key)) continue;
        if (earliest !== null && latest !== null) {
          if (conversation._creationTime < earliest - DAY_MS || conversation._creationTime > latest + DAY_MS) continue;
        }
      }
      const messages = await ctx.db
        .query("messages")
        .withIndex("by_conversation", (q) => q.eq("conversationId", conversation._id))
        .order("asc")
        .take(100);
      all.push({ conversation, messages });
    }
  }
  const openRows = await ctx.db
    .query("unansweredQuestions")
    .withIndex("by_workspace_status", (q) => q.eq("workspaceId", workspaceId).eq("status", "open"))
    .collect();
  const unansweredFiltered = botFilter ? openRows.filter((r) => r.botId === botFilter) : openRows;
  const periodRows = daySet
    ? unansweredFiltered.filter((r) => daySet.has(dayKey(r._creationTime, workspace.timezone)))
    : unansweredFiltered;
  return {
    workspace,
    bots,
    conversations: all,
    unansweredOpen: unansweredFiltered.length,
    unansweredPeriod: periodRows.length,
  };
}

type InsightSummary = {
  dayKeys: string[];
  conversations: number;
  resolvedByBot: number;
  resolutionRate: number | null;
  handoffs: number;
  unanswered: number;
  avgFirstResponseMs: number | null;
  estRecoveredKobo: number;
  estMissedKobo: number;
  recoveredCount: number;
  missedCount: number;
  avgOrderValueKobo: number | null;
  conversionFactor: number;
  channelSplit: Array<{ channel: string; count: number; share: number }>;
  busiestHours: Array<{ hour: number; count: number }>;
  topQuestions: Array<{ question: string; answered: number; unanswered: number; count: number }>;
  series: Array<{ day: string; conversations: number; resolved: number }>;
};

function analyze(loaded: Loaded, days: string[]): InsightSummary {
  const tz = loaded.workspace.timezone;
  const avgOrder = loaded.workspace.avgOrderValueKobo ?? null;
  const byDay = new Map<string, { conversations: number; resolved: number }>();
  for (const day of days) byDay.set(day, { conversations: 0, resolved: 0 });
  const channels = new Map<string, number>();
  const hours = Array.from({ length: 24 }, () => 0);
  const questions = new Map<string, { question: string; answered: number; unanswered: number }>();
  let resolvedByBot = 0;
  let handoffs = 0;
  let recoveredCount = 0;
  let missedCount = 0;
  let firstResponseTotal = 0;
  let firstResponseCount = 0;

  for (const { conversation, messages } of loaded.conversations) {
    const key = dayKey(conversation._creationTime, tz);
    const bucket = byDay.get(key);
    if (bucket) {
      bucket.conversations += 1;
      if (conversation.resolvedByBot) bucket.resolved += 1;
    }
    channels.set(conversation.channel, (channels.get(conversation.channel) ?? 0) + 1);
    if (conversation.resolvedByBot) resolvedByBot += 1;

    const botMessages = messages.filter((m) => m.role === "bot");
    const hadEscalation = botMessages.some((m) => m.meta?.decision === "escalated");
    const isHandoff = hadEscalation || conversation.status === "handoff" || conversation.status === "owner";
    if (isHandoff) handoffs += 1;

    const firstCustomer = messages.find((m) => m.role === "customer");
    const firstBot = botMessages.find((m) => m.meta?.decision);
    if (firstCustomer && firstBot && firstBot._creationTime >= firstCustomer._creationTime) {
      firstResponseTotal += firstBot._creationTime - firstCustomer._creationTime;
      firstResponseCount += 1;
    }

    const intents = new Set<string>();
    for (const m of botMessages) {
      if (m.meta?.intent) intents.add(m.meta.intent);
    }
    if (conversation.intent) intents.add(conversation.intent);
    const revenueIntent = [...intents].some((i) => REVENUE_INTENTS.has(i));
    if (conversation.resolvedByBot && revenueIntent) recoveredCount += 1;
    const unresolved = conversation.status !== "resolved" && !conversation.resolvedByBot;
    const olderThan24h =
      Date.now() - conversation._creationTime >= DAY_MS || conversation.lastMessageAt - conversation._creationTime >= DAY_MS;
    if (isHandoff && unresolved && olderThan24h && revenueIntent) missedCount += 1;

    for (let i = 0; i < messages.length; i++) {
      const message = messages[i];
      if (message.role === "customer") {
        const hour = hourIn(message._creationTime, tz);
        hours[hour] += 1;
        const nextBot = messages.slice(i + 1).find((m) => m.role === "bot");
        const answered = nextBot?.meta?.decision === "answered";
        const normalized = message.content.trim().toLowerCase().replace(/\s+/g, " ").slice(0, 200);
        if (normalized) {
          const row = questions.get(normalized) ?? { question: message.content.trim().slice(0, 200), answered: 0, unanswered: 0 };
          if (answered) row.answered += 1;
          else row.unanswered += 1;
          questions.set(normalized, row);
        }
      }
    }
  }

  const estRecoveredKobo = avgOrder ? Math.round(recoveredCount * avgOrder * CONVERSION_FACTOR) : 0;
  const estMissedKobo = avgOrder ? Math.round(missedCount * avgOrder * CONVERSION_FACTOR) : 0;
  const sortedQuestions = [...questions.values()]
    .map((q) => ({ ...q, count: q.answered + q.unanswered }))
    .sort((a, b) => b.count - a.count || a.question.localeCompare(b.question))
    .slice(0, 10);
  const totalChannel = [...channels.values()].reduce((a, b) => a + b, 0) || 1;

  return {
    dayKeys: days,
    conversations: loaded.conversations.length,
    resolvedByBot,
    resolutionRate: loaded.conversations.length > 0 ? resolvedByBot / loaded.conversations.length : null,
    handoffs,
    unanswered: loaded.unansweredOpen,
    avgFirstResponseMs: firstResponseCount > 0 ? Math.round(firstResponseTotal / firstResponseCount) : null,
    estRecoveredKobo,
    estMissedKobo,
    recoveredCount,
    missedCount,
    avgOrderValueKobo: avgOrder,
    conversionFactor: CONVERSION_FACTOR,
    channelSplit: [...channels.entries()].map(([channel, count]) => ({
      channel,
      count,
      share: count / totalChannel,
    })).sort((a, b) => b.count - a.count),
    busiestHours: hours.map((count, hour) => ({ hour, count })),
    topQuestions: sortedQuestions,
    series: days.map((day) => ({
      day,
      conversations: byDay.get(day)?.conversations ?? 0,
      resolved: byDay.get(day)?.resolved ?? 0,
    })),
  };
}

function rangeDayKeys(timeZone: string, rangeDays: number, now = Date.now()): string[] {
  const keys: string[] = [];
  for (let i = rangeDays - 1; i >= 0; i--) keys.push(dayKey(now - i * DAY_MS, timeZone));
  return keys;
}

async function workspaceRange(ctx: QueryCtx | MutationCtx, workspaceId: Id<"workspaces">, rangeDays: number) {
  const workspace = await ctx.db.get(workspaceId);
  if (!workspace) throw new Error("Workspace not found.");
  const days = rangeDayKeys(workspace.timezone, rangeDays);
  const loaded = await loadWorkspace(ctx, workspaceId, days);
  return analyze(loaded, days);
}

export const overview = query({
  args: { workspaceId: v.id("workspaces"), rangeDays: v.optional(RANGE_DAYS) },
  handler: async (ctx, args) => {
    await requireMember(ctx, args.workspaceId, "viewer");
    return await workspaceRange(ctx, args.workspaceId, args.rangeDays ?? 7);
  },
});

export const chartSeries = query({
  args: { workspaceId: v.id("workspaces"), rangeDays: v.optional(RANGE_DAYS) },
  handler: async (ctx, args) => {
    await requireMember(ctx, args.workspaceId, "viewer");
    const summary = await workspaceRange(ctx, args.workspaceId, args.rangeDays ?? 7);
    return summary.series;
  },
});

export const topQuestions = query({
  args: { workspaceId: v.id("workspaces"), rangeDays: v.optional(RANGE_DAYS) },
  handler: async (ctx, args) => {
    await requireMember(ctx, args.workspaceId, "viewer");
    const summary = await workspaceRange(ctx, args.workspaceId, args.rangeDays ?? 7);
    return summary.topQuestions;
  },
});

export const revenue = query({
  args: { workspaceId: v.id("workspaces"), rangeDays: v.optional(RANGE_DAYS) },
  handler: async (ctx, args) => {
    await requireMember(ctx, args.workspaceId, "viewer");
    const summary = await workspaceRange(ctx, args.workspaceId, args.rangeDays ?? 7);
    return {
      avgOrderValueKobo: summary.avgOrderValueKobo,
      conversionFactor: summary.conversionFactor,
      estRecoveredKobo: summary.estRecoveredKobo,
      estMissedKobo: summary.estMissedKobo,
      recoveredCount: summary.recoveredCount,
      missedCount: summary.missedCount,
    };
  },
});

/** Daily rollup for the cron and tests. Idempotent per bot and day. */
export const rollupDaily = internalMutation({
  args: { botId: v.optional(v.id("bots")), day: v.optional(v.string()) },
  handler: async (ctx, args): Promise<{ bots: number; day: string | null }> => {
    let bots: Doc<"bots">[];
    if (args.botId) {
      const bot = await ctx.db.get(args.botId);
      bots = bot ? [bot] : [];
    } else {
      bots = await ctx.db.query("bots").take(200);
    }
    let rolled = 0;
    let lastDay: string | null = null;
    for (const bot of bots) {
      const workspace = await ctx.db.get(bot.workspaceId);
      if (!workspace) continue;
      const tz = workspace.timezone;
      const days = args.day ? [args.day] : [dayKey(Date.now(), tz), dayKey(Date.now() - DAY_MS, tz)];
      for (const day of days) {
        const loaded = await loadWorkspace(ctx, workspace._id, [day], bot._id);
        const summary = analyze(loaded, [day]);
        const existing = await ctx.db
          .query("insightsDaily")
          .withIndex("by_bot_day", (q) => q.eq("botId", bot._id).eq("day", day))
          .unique();
        const row = {
          botId: bot._id,
          day,
          conversations: summary.conversations,
          resolvedByBot: summary.resolvedByBot,
          handoffs: summary.handoffs,
          unanswered: loaded.unansweredPeriod,
          estRecoveredKobo: summary.estRecoveredKobo,
          estMissedKobo: summary.estMissedKobo,
        };
        if (existing) await ctx.db.patch(existing._id, row);
        else await ctx.db.insert("insightsDaily", row);
        rolled += 1;
        lastDay = day;
      }
      {
        for (const day of days) {
          const weekStart = weekStartFor(Date.parse(`${day}T12:00:00Z`), tz);
          const weekDays: string[] = [];
          const start = Date.parse(`${weekStart}T12:00:00Z`);
          for (let i = 0; i < 7; i++) weekDays.push(dayKey(start + i * DAY_MS, "UTC"));
          const weekLoaded = await loadWorkspace(ctx, workspace._id, weekDays, bot._id);
          const week = analyze(weekLoaded, weekDays);
          const old = await ctx.db
            .query("topQuestions")
            .withIndex("by_bot_week", (q) => q.eq("botId", bot._id).eq("weekStart", weekStart))
            .collect();
          for (const row of old) await ctx.db.delete(row._id);
          for (const q of week.topQuestions) {
            if (q.answered > 0) {
              await ctx.db.insert("topQuestions", {
                botId: bot._id,
                weekStart,
                question: q.question,
                count: q.answered,
                answered: true,
              });
            }
            if (q.unanswered > 0) {
              await ctx.db.insert("topQuestions", {
                botId: bot._id,
                weekStart,
                question: q.question,
                count: q.unanswered,
                answered: false,
              });
            }
          }
        }
      }
    }
    return { bots: rolled, day: lastDay };
  },
});

export const weekStats = internalQuery({
  args: { workspaceId: v.id("workspaces"), weekStart: v.string() },
  handler: async (ctx, args) => {
    const workspace = await ctx.db.get(args.workspaceId);
    if (!workspace) throw new Error("Workspace not found.");
    const days: string[] = [];
    const start = Date.parse(`${args.weekStart}T12:00:00Z`);
    for (let i = 0; i < 7; i++) days.push(dayKey(start + i * DAY_MS, "UTC"));
    const loaded = await loadWorkspace(ctx, args.workspaceId, days);
    const summary = analyze(loaded, days);
    return {
      workspaceId: args.workspaceId,
      workspaceName: workspace.name,
      weekStart: args.weekStart,
      conversations: summary.conversations,
      resolvedByBot: summary.resolvedByBot,
      resolutionRate: summary.resolutionRate,
      handoffs: summary.handoffs,
      unansweredOpen: loaded.unansweredOpen,
      avgFirstResponseMs: summary.avgFirstResponseMs,
      estRecoveredKobo: summary.estRecoveredKobo,
      estMissedKobo: summary.estMissedKobo,
      recoveredCount: summary.recoveredCount,
      missedCount: summary.missedCount,
      avgOrderValueKobo: summary.avgOrderValueKobo,
      topQuestions: summary.topQuestions.slice(0, 5),
      channelSplit: summary.channelSplit,
    };
  },
});
