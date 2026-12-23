import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { api, internal } from "../convex/_generated/api";
import { createUser, setup } from "./helpers";

const ISSUER = "https://parley-test.clerk.accounts.dev";

function clerkIdentity(subject: string, email?: string) {
  return {
    subject,
    issuer: ISSUER,
    tokenIdentifier: `${ISSUER}|${subject}`,
    ...(email ? { email } : {}),
  };
}

describe("Clerk identity mapping during the migration", () => {
  beforeEach(() => vi.stubEnv("CLERK_JWT_ISSUER_DOMAIN", ISSUER));
  afterEach(() => vi.unstubAllEnvs());

  test("links a Clerk identity to the existing users row by verified email", async () => {
    const t = setup();
    const userId = await createUser(t, "amaka@example.com");
    const as = t.withIdentity(clerkIdentity("user_clerk1", "amaka@example.com"));

    const result = await as.mutation(api.users.syncClerk, {});
    expect(result?.userId).toBe(userId);

    const data = await t.run(async (ctx) => ({
      users: await ctx.db.query("users").collect(),
      memberships: await ctx.db.query("memberships").collect(),
    }));
    expect(data.users).toHaveLength(1);
    expect(data.users[0].clerkId).toBe("user_clerk1");
    expect(data.memberships[0].userId).toBe(userId);
  });

  test("creates a users row and workspace for a first-time Clerk identity", async () => {
    const t = setup();
    const as = t.withIdentity(clerkIdentity("user_clerk2", "new@example.com"));

    const result = await as.mutation(api.users.syncClerk, {});
    expect(result?.workspaceId).toBeTruthy();

    const me = await as.query(api.users.me, {});
    expect(me.email).toBe("new@example.com");
    const current = await as.query(api.workspaces.current, {});
    expect(current?.workspace._id).toBe(result?.workspaceId);
  });

  test("queries resolve a Clerk identity by email before the link is persisted", async () => {
    const t = setup();
    const userId = await createUser(t, "bolu@example.com");
    const as = t.withIdentity(clerkIdentity("user_clerk3", "bolu@example.com"));

    const me = await as.query(api.users.me, {});
    expect(me.userId).toBe(userId);
  });

  test("a Clerk subject is never treated as a Convex Auth user id", async () => {
    const t = setup();
    const userId = await createUser(t, "ade@example.com");
    await t.mutation(internal.users.bootstrap, { userId: userId as never });
    const as = t.withIdentity(clerkIdentity("user_clerk4", "ade@example.com"));

    // Convex Auth parses `issuer|subject` from the token identifier; before the
    // issuer check this returned "user_clerk4" as a users Id and db.get threw
    // "Unable to decode ID: ID wasn't valid base32".
    const current = await as.query(api.workspaces.current, {});
    expect(current?.role).toBe("owner");
  });

  test("the internal resolver used by actions returns the linked user", async () => {
    const t = setup();
    const userId = await createUser(t, "chi@example.com");
    const as = t.withIdentity(clerkIdentity("user_clerk5", "chi@example.com"));

    expect(await as.query(internal.identity.resolve, {})).toBe(userId);
  });

  test("an identity from another issuer has nothing to sync", async () => {
    const t = setup();
    const result = await t
      .withIdentity({
        subject: "someone",
        issuer: "https://other.example",
        tokenIdentifier: "https://other.example|someone",
      })
      .mutation(api.users.syncClerk, {});
    expect(result).toBeNull();
  });
});
