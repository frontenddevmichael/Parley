import { describe, expect, test } from "vitest";
import { api, internal } from "../convex/_generated/api";
import { asUser, createUser, setup } from "./helpers";

describe("first sign-in bootstrap", () => {
  test("creates profile, workspace, and owner membership", async () => {
    const t = setup();
    const userId = await createUser(t, "amaka@example.com");
    await t.mutation(internal.users.bootstrap, { userId: userId as never });

    const data = await t.run(async (ctx) => {
      const profiles = await ctx.db.query("userProfiles").collect();
      const workspaces = await ctx.db.query("workspaces").collect();
      const memberships = await ctx.db.query("memberships").collect();
      const subscriptions = await ctx.db.query("subscriptions").collect();
      return { profiles, workspaces, memberships, subscriptions };
    });
    expect(data.profiles).toHaveLength(1);
    expect(data.workspaces).toHaveLength(1);
    expect(data.memberships).toHaveLength(1);
    expect(data.memberships[0].role).toBe("owner");
    expect(data.memberships[0].workspaceId).toBe(data.workspaces[0]._id);
    expect(data.subscriptions[0].status).toBe("free");

    const current = await asUser(t, userId).query(api.workspaces.current, {});
    expect(current?.workspace._id).toBe(data.workspaces[0]._id);
    expect(current?.role).toBe("owner");
  });

  test("bootstrap is idempotent", async () => {
    const t = setup();
    const userId = await createUser(t, "amaka@example.com");
    await t.mutation(internal.users.bootstrap, { userId: userId as never });
    await t.mutation(internal.users.bootstrap, { userId: userId as never });
    const count = await t.run(async (ctx) => (await ctx.db.query("workspaces").collect()).length);
    expect(count).toBe(1);
  });

  test("creating a second workspace sets it as default only when none exists", async () => {
    const t = setup();
    const userId = await createUser(t, "amaka@example.com");
    const as = asUser(t, userId);
    const first = await as.mutation(api.workspaces.create, { name: "Maison Ola" });
    const second = await as.mutation(api.workspaces.create, { name: "Second" });
    const current = await as.query(api.workspaces.current, {});
    expect(current?.workspace._id).toBe(first);
    expect(second).not.toBe(first);
    await as.mutation(api.workspaces.setDefault, { workspaceId: second });
    const switched = await as.query(api.workspaces.current, {});
    expect(switched?.workspace._id).toBe(second);
  });

  test("theme preference is saved", async () => {
    const t = setup();
    const userId = await createUser(t, "amaka@example.com");
    await asUser(t, userId).mutation(api.users.setTheme, { theme: "dark" });
    const me = await asUser(t, userId).query(api.users.me, {});
    expect(me.theme).toBe("dark");
  });
});
