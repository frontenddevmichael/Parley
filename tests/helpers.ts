import { convexTest } from "convex-test";
import rateLimiterTest from "@convex-dev/rate-limiter/test";
import { vi } from "vitest";
import schema from "../convex/schema";
import { api, internal } from "../convex/_generated/api";

/** Test Clerk issuer. Set before any test stubs env so convex-test reads it live. */
export const CLERK_ISSUER = "https://parley-test.clerk.accounts.dev";
if (!process.env.CLERK_JWT_ISSUER_DOMAIN) process.env.CLERK_JWT_ISSUER_DOMAIN = CLERK_ISSUER;

export function setup() {
  const t = convexTest(schema, import.meta.glob("../convex/**/*.ts"));
  rateLimiterTest.register(t);
  return t;
}

export async function createUser(
  t: ReturnType<typeof setup>,
  email: string,
): Promise<string> {
  const userId = await t.run(async (ctx) => {
    return await ctx.db.insert("users", { email, name: email.split("@")[0] });
  });
  // The Clerk subject is the users row id, so asUser() resolves by clerkId.
  await t.run(async (ctx) => {
    await ctx.db.patch(userId, { clerkId: userId });
  });
  return userId;
}

export function asUser(t: ReturnType<typeof setup>, userId: string) {
  return t.withIdentity({
    issuer: CLERK_ISSUER,
    subject: userId,
    tokenIdentifier: `${CLERK_ISSUER}|${userId}`,
  });
}

export async function createWorkspaceFor(
  t: ReturnType<typeof setup>,
  userId: string,
  name = "Test workspace",
): Promise<string> {
  const as = asUser(t, userId);
  return await as.mutation(api.workspaces.create, { name });
}

export async function addMember(
  t: ReturnType<typeof setup>,
  workspaceId: string,
  userId: string,
  role: "owner" | "admin" | "editor" | "viewer",
) {
  await t.run(async (ctx) => {
    await ctx.db.insert("memberships", {
      workspaceId: workspaceId as never,
      userId: userId as never,
      role,
    });
  });
}

export async function bootstrapProfile(t: ReturnType<typeof setup>, userId: string) {
  await t.mutation(internal.users.bootstrap, { userId: userId as never });
}

export function resetEnv() {
  vi.unstubAllEnvs();
}
