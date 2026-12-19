import { v } from "convex/values";
import { query } from "./_generated/server";
import { requireMember } from "./lib/authz";

export const palette = query({
  args: { workspaceId: v.id("workspaces"), query: v.string() },
  handler: async (ctx, args) => {
    await requireMember(ctx, args.workspaceId, "viewer");
    const q = args.query.trim().toLowerCase();
    const bots = await ctx.db
      .query("bots")
      .withIndex("by_workspace", (q2) => q2.eq("workspaceId", args.workspaceId))
      .take(20);
    const matchedBots = bots
      .filter((b) => !q || b.name.toLowerCase().includes(q))
      .slice(0, 5)
      .map((b) => ({ _id: b._id, name: b.name, status: b.status }));

    const factsOut: Array<{ _id: string; botId: string; statement: string; category: string }> = [];
    if (q) {
      const seen = new Set<string>();
      for (const bot of bots.slice(0, 5)) {
        const found = await ctx.db
          .query("facts")
          .withSearchIndex("search_statement", (s) =>
            s.search("statement", args.query.trim()).eq("botId", bot._id).eq("status", "confirmed"),
          )
          .take(5);
        for (const fact of found) {
          seen.add(fact._id);
          factsOut.push({ _id: fact._id, botId: bot._id, statement: fact.statement, category: fact.category });
        }
        if (factsOut.length >= 8) continue;
        const recent = await ctx.db
          .query("facts")
          .withIndex("by_bot_status", (q2) => q2.eq("botId", bot._id).eq("status", "confirmed"))
          .take(60);
        for (const fact of recent) {
          if (seen.has(fact._id)) continue;
          if (!fact.statement.toLowerCase().includes(q)) continue;
          seen.add(fact._id);
          factsOut.push({ _id: fact._id, botId: bot._id, statement: fact.statement, category: fact.category });
          if (factsOut.length >= 8) break;
        }
      }
    }
    const convs = await ctx.db
      .query("conversations")
      .withIndex("by_workspace_lastMessage", (q2) => q2.eq("workspaceId", args.workspaceId))
      .order("desc")
      .take(80);
    const matchedConvs: Array<{
      _id: string;
      label: string;
      preview: string;
      status: string;
      lastMessageAt: number;
    }> = [];
    for (const c of convs) {
      if (matchedConvs.length >= 5) break;
      if (c.channel === "sandbox") continue;
      const hay = `${c.visitor.label} ${c.visitor.name ?? ""} ${c.visitor.phone ?? ""} ${c.visitor.email ?? ""} ${c.lastMessagePreview}`.toLowerCase();
      let matches = !q || hay.includes(q);
      let preview = c.lastMessagePreview;
      if (!matches && q) {
        const msgs = await ctx.db
          .query("messages")
          .withIndex("by_conversation", (q2) => q2.eq("conversationId", c._id))
          .take(30);
        const hit = msgs.find((m) => m.role === "customer" && m.content.toLowerCase().includes(q));
        if (hit) {
          matches = true;
          preview = hit.content.slice(0, 140);
        }
      }
      if (!matches) continue;
      matchedConvs.push({
        _id: c._id,
        label: c.visitor.label,
        preview,
        status: c.status,
        lastMessageAt: c.lastMessageAt,
      });
    }
    const unansweredRows = await ctx.db
      .query("unansweredQuestions")
      .withIndex("by_workspace_status", (q2) => q2.eq("workspaceId", args.workspaceId).eq("status", "open"))
      .take(30);
    const matchedUnanswered = unansweredRows
      .filter((r) => !q || r.question.toLowerCase().includes(q))
      .slice(0, 5)
      .map((r) => ({ _id: r._id, question: r.question, count: r.count }));
    return { bots: matchedBots, facts: factsOut.slice(0, 8), conversations: matchedConvs, unanswered: matchedUnanswered };
  },
});
