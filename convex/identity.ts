import { internalQuery } from "./_generated/server";
import { getAuthUserId } from "./lib/identity";

/**
 * Users row id for the current identity. Actions (which have no db) call this
 * through ctx.runQuery; see convex/lib/identity.ts.
 */
export const resolve = internalQuery({
  args: {},
  handler: async (ctx) => await getAuthUserId(ctx),
});
