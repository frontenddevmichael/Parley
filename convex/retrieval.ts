import { v } from "convex/values";
import { internalAction } from "./_generated/server";
import { internal } from "./_generated/api";
import { embed } from "./lib/ai";
import { fuseRankings } from "./lib/answerCore";

type RetrievedFact = {
  factId: string;
  statement: string;
  category: string;
  evidence?: string;
  score: number;
};

export const retrieve = internalAction({
  args: { botId: v.id("bots"), query: v.string() },
  handler: async (ctx, args): Promise<RetrievedFact[]> => {
    const { embeddings } = await embed([args.query]);
    const vector = embeddings[0];
    if (!vector) return [];
    const rawHits = await ctx.vectorSearch("facts", "by_embedding", {
      vector,
      limit: 16,
      filter: (q) => q.eq("botId", args.botId),
    });
    const ids = rawHits.map((hit) => hit._id);
    const candidates: Array<{ factId: string; statement: string; category: string; status: string; evidence?: string }> =
      await ctx.runQuery(internal.facts.getManyByIds, { factIds: ids });
    const confirmed = new Map<string, { factId: string; statement: string; category: string; status: string; evidence?: string }>(
      candidates.filter((f) => f.status === "confirmed").map((f) => [f.factId, f]),
    );
    const vectorHits = rawHits
      .filter((hit) => confirmed.has(hit._id as string))
      .map((hit) => ({ factId: hit._id as string, score: 1 - hit._score }));
    const textHits: Array<{ factId: string }> = await ctx.runQuery(internal.facts.textSearch, {
      botId: args.botId,
      query: args.query,
    });
    const fused = fuseRankings(vectorHits, textHits, 6);
    return fused
      .map((item) => {
        const fact = confirmed.get(item.factId);
        if (!fact) return null;
        return {
          factId: item.factId,
          statement: fact.statement,
          category: fact.category,
          evidence: fact.evidence,
          score: item.score,
        };
      })
      .filter((item): item is NonNullable<typeof item> => item !== null);
  },
});

