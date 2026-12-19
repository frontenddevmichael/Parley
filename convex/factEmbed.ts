import { v } from "convex/values";
import { internalAction } from "./_generated/server";
import { internal } from "./_generated/api";
import { embed } from "./lib/ai";

export const embedFact = internalAction({
  args: { factId: v.id("facts") },
  handler: async (ctx, args): Promise<void> => {
    const fact: { _id: string; statement: string; hasEmbedding: boolean } | null = await ctx.runQuery(
      internal.facts.getForEmbedding,
      { factId: args.factId },
    );
    if (!fact || fact.hasEmbedding) return;
    try {
      const { embeddings } = await embed([fact.statement]);
      const vector = embeddings[0];
      if (!vector) return;
      await ctx.runMutation(internal.facts.setEmbedding, { factId: args.factId, embedding: vector });
    } catch (error) {
      await ctx.runMutation(internal.answerInternal.recordSystemEvent, {
        level: "warn",
        scope: "facts.embed",
        message: error instanceof Error ? error.message.slice(0, 300) : "Could not embed a fact.",
      });
    }
  },
});
