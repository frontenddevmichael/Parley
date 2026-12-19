import { convexTest } from "convex-test";
import rateLimiterTest from "@convex-dev/rate-limiter/test";
import { vi } from "vitest";
import schema from "../convex/schema";
import { api, internal } from "../convex/_generated/api";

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
  return userId;
}

export function asUser(t: ReturnType<typeof setup>, userId: string) {
  return t.withIdentity({ subject: userId });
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
