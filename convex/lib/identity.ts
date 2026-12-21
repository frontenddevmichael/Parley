import { getAuthUserId as getConvexAuthUserId } from "@convex-dev/auth/server";
import { makeFunctionReference } from "convex/server";
import { env } from "../_generated/server";
import type { ActionCtx, MutationCtx, QueryCtx } from "../_generated/server";
import type { Id } from "../_generated/dataModel";

type DataCtx = QueryCtx | MutationCtx;

/** Actions have no db, so they resolve the users row through this internal query. */
const resolveIdentity = makeFunctionReference<"query", Record<string, never>, Id<"users"> | null>(
  "identity:resolve",
);

/** Clerk's Frontend API URL without a trailing slash, or null when not configured. */
export function clerkIssuer(): string | null {
  const domain = env.CLERK_JWT_ISSUER_DOMAIN;
  return domain ? domain.replace(/\/$/, "") : null;
}

/**
 * Resolve the signed-in identity to a users row.
 *
 * During the Clerk migration both providers are accepted: a Convex Auth session
 * first, then a Clerk identity matched by clerkId (or by verified email until
 * users.syncClerk persists the link). After cutover, only the Clerk branch stays.
 */
export async function getAuthUserId(ctx: DataCtx | ActionCtx): Promise<Id<"users"> | null> {
  const identity = await ctx.auth.getUserIdentity();
  const isClerk = identity !== null && identity.issuer === clerkIssuer();

  if (!isClerk) return await getConvexAuthUserId(ctx);

  if (!("db" in ctx)) return await ctx.runQuery(resolveIdentity, {});

  const byClerk = await ctx.db
    .query("users")
    .withIndex("by_clerk_id", (q) => q.eq("clerkId", identity.subject))
    .unique();
  if (byClerk) return byClerk._id;

  const email = identity.email;
  if (email) {
    const byEmail = await ctx.db
      .query("users")
      .withIndex("email", (q) => q.eq("email", email))
      .unique();
    if (byEmail) return byEmail._id;
  }
  return null;
}
