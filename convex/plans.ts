import { query } from "./_generated/server";

/** Public plan list for the pricing page. Plans are seeded (three static rows). */
export const listPublic = query({
  args: {},
  handler: async (ctx) => {
    const plans = await ctx.db.query("plans").collect();
    return plans
      .sort((a, b) => a.priceKobo - b.priceKobo || a.name.localeCompare(b.name))
      .map((plan) => ({
        key: plan.key,
        name: plan.name,
        priceKobo: plan.priceKobo,
        limits: plan.limits,
      }));
  },
});
