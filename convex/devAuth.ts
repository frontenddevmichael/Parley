import { v } from "convex/values";
import { ConvexError } from "convex/values";
import { internalMutation, mutation } from "./_generated/server";
import { internal } from "./_generated/api";

function assertDevFlags() {
  if (process.env.ALLOW_TEST_LOGIN !== "true") {
    throw new ConvexError("Test login is disabled.");
  }
  const deployment = process.env.CONVEX_DEPLOYMENT ?? "";
  if (!deployment.startsWith("dev:")) {
    throw new ConvexError("Test login is only allowed on a dev deployment.");
  }
}

/**
 * Dev-only test login guard (doc 08 section 7).
 * Returns the QA test email when test login is allowed; throws otherwise.
 */
export const assertTestLoginAllowed = mutation({
  args: {},
  handler: async () => {
    assertDevFlags();
    const email = process.env.QA_TEST_EMAIL;
    if (!email) throw new ConvexError("QA_TEST_EMAIL is not set.");
    return { email };
  },
});

export const clearTestRateLimit = internalMutation({
  args: {},
  handler: async (ctx) => {
    assertDevFlags();
    const rows = await ctx.db.query("authRateLimits").collect();
    for (const row of rows) await ctx.db.delete(row._id);
    return { cleared: rows.length };
  },
});

export const findOrCreateUser = internalMutation({
  args: { email: v.string() },
  handler: async (ctx, args) => {
    assertDevFlags();
    if (!process.env.QA_TEST_EMAIL || args.email !== process.env.QA_TEST_EMAIL) {
      throw new ConvexError("Test login is not allowed for this email.");
    }
    const existing = await ctx.db
      .query("users")
      .filter((q) => q.eq(q.field("email"), args.email))
      .first();
    if (existing) {
      await ctx.runMutation(internal.users.bootstrap, { userId: existing._id });
      return existing._id;
    }
    const userId = await ctx.db.insert("users", { email: args.email, name: "QA Tester" });
    await ctx.runMutation(internal.users.bootstrap, { userId });
    return userId;
  },
});
