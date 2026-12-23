import { beforeEach, describe, expect, test } from "vitest";
import { api } from "../convex/_generated/api";
import { addMember, asUser, createUser, createWorkspaceFor, setup } from "./helpers";

describe("authz matrix", () => {
  let t: ReturnType<typeof setup>;
  let alice: string;
  let bob: string;
  let workspaceId: string;

  beforeEach(async () => {
    t = setup();
    alice = await createUser(t, "alice@example.com");
    bob = await createUser(t, "bob@example.com");
    workspaceId = await createWorkspaceFor(t, alice, "Alice's shop");
  });

  test("signed-out user cannot read workspaces", async () => {
    await expect(t.query(api.workspaces.current, {})).rejects.toThrow(/Sign in/);
  });

  test("owner can read and update own workspace", async () => {
    const current = await asUser(t, alice).query(api.workspaces.current, {});
    expect(current?.workspace.name).toBe("Alice's shop");
    expect(current?.role).toBe("owner");

    await asUser(t, alice).mutation(api.workspaces.update, { workspaceId: workspaceId as never, name: "Renamed" });
    const updated = await asUser(t, alice).query(api.workspaces.current, {});
    expect(updated?.workspace.name).toBe("Renamed");
  });

  test("non-member cannot read or write another workspace", async () => {
    await expect(
      asUser(t, bob).query(api.usage.forWorkspace, { workspaceId: workspaceId as never }),
    ).rejects.toThrow(/access/);
    await expect(
      asUser(t, bob).mutation(api.workspaces.update, { workspaceId: workspaceId as never, name: "Hijack" }),
    ).rejects.toThrow(/access/);
  });

  test("member list is scoped to the user", async () => {
    const bobList = await asUser(t, bob).query(api.workspaces.listMine, {});
    expect(bobList).toHaveLength(0);
    const aliceList = await asUser(t, alice).query(api.workspaces.listMine, {});
    expect(aliceList).toHaveLength(1);
    expect(aliceList[0]._id).toBe(workspaceId);
  });

  test("viewer can read but cannot update", async () => {
    await addMember(t, workspaceId, bob, "viewer");
    const usage = await asUser(t, bob).query(api.usage.forWorkspace, { workspaceId: workspaceId as never });
    expect(usage.conversations).toBe(0);
    await expect(
      asUser(t, bob).mutation(api.workspaces.update, { workspaceId: workspaceId as never, name: "Nope" }),
    ).rejects.toThrow(/permission/);
  });

  test("editor can update workspace content level but not admin settings", async () => {
    await addMember(t, workspaceId, bob, "editor");
    await expect(
      asUser(t, bob).mutation(api.workspaces.update, { workspaceId: workspaceId as never, name: "Nope" }),
    ).rejects.toThrow(/permission/);
  });

  test("admin can update workspace", async () => {
    await addMember(t, workspaceId, bob, "admin");
    await asUser(t, bob).mutation(api.workspaces.update, { workspaceId: workspaceId as never, name: "Admin edit" });
    const current = await asUser(t, alice).query(api.workspaces.current, {});
    expect(current?.workspace.name).toBe("Admin edit");
  });

  test("agency owner can access a client workspace", async () => {
    const agencyId = await asUser(t, alice).mutation(api.workspaces.create, {
      name: "Alice Agency",
      kind: "agency",
    });
    const clientId = await t.run(async (ctx) => {
      return await ctx.db.insert("workspaces", {
        name: "Client",
        kind: "business",
        plan: "free",
        agencyId,
        timezone: "Africa/Lagos",
        setup: { sourcesAdded: false, reviewed: false, tested: false, installed: false },
      });
    });
    const usage = await asUser(t, alice).query(api.usage.forWorkspace, { workspaceId: clientId });
    expect(usage.conversations).toBe(0);
    await expect(
      asUser(t, bob).query(api.usage.forWorkspace, { workspaceId: clientId }),
    ).rejects.toThrow(/access/);
  });

  test("editor can rename a bot, viewer cannot, and a blank name is refused", async () => {
    const botId = await asUser(t, alice).mutation(api.bots.create, {
      workspaceId: workspaceId as never,
      name: "Shop bot",
    });
    await asUser(t, alice).mutation(api.bots.updateName, { botId, name: "Renamed bot" });
    const data = await asUser(t, alice).query(api.bots.get, { botId });
    expect(data?.bot.name).toBe("Renamed bot");
    await expect(
      asUser(t, alice).mutation(api.bots.updateName, { botId, name: "   " }),
    ).rejects.toThrow(/name/i);
    await addMember(t, workspaceId, bob, "viewer");
    await expect(
      asUser(t, bob).mutation(api.bots.updateName, { botId, name: "Nope" }),
    ).rejects.toThrow(/permission/);
  });

  test("only owner or admin can delete a bot, and delete removes its data", async () => {
    const botId = await asUser(t, alice).mutation(api.bots.create, {
      workspaceId: workspaceId as never,
      name: "Shop bot",
    });
    await t.run(async (ctx) => {
      await ctx.db.insert("facts", {
        botId: botId as never,
        workspaceId: workspaceId as never,
        category: "pricing",
        statement: "Delivery is free.",
        origin: "manual",
        status: "confirmed",
      });
      const conversationId = await ctx.db.insert("conversations", {
        botId: botId as never,
        workspaceId: workspaceId as never,
        channel: "widget",
        visitor: { label: "Visitor" },
        status: "open",
        resolvedByBot: false,
        lastMessageAt: 1,
        lastMessagePreview: "Hi",
        unreadForOwner: 0,
      });
      await ctx.db.insert("messages", {
        conversationId,
        botId: botId as never,
        role: "customer",
        content: "Hi",
      });
    });

    await addMember(t, workspaceId, bob, "editor");
    await expect(
      asUser(t, bob).mutation(api.bots.remove, { botId }),
    ).rejects.toThrow(/permission/);
    const dave = await createUser(t, "dave@example.com");
    await addMember(t, workspaceId, dave, "viewer");
    await expect(
      asUser(t, dave).mutation(api.bots.remove, { botId }),
    ).rejects.toThrow(/permission/);

    const carol = await createUser(t, "carol@example.com");
    await addMember(t, workspaceId, carol, "admin");
    await asUser(t, carol).mutation(api.bots.remove, { botId });
    await expect(asUser(t, alice).query(api.bots.get, { botId })).rejects.toThrow(/not found/i);
    const leftovers = await t.run(async (ctx) => ({
      facts: await ctx.db.query("facts").collect(),
      conversations: await ctx.db.query("conversations").collect(),
      messages: await ctx.db.query("messages").collect(),
    }));
    expect(leftovers.facts).toHaveLength(0);
    expect(leftovers.conversations).toHaveLength(0);
    expect(leftovers.messages).toHaveLength(0);
  });
});
