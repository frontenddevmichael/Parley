import { afterEach, describe, expect, test } from "vitest";
import { api, internal } from "../convex/_generated/api";
import type { Id } from "../convex/_generated/dataModel";
import { periodKey } from "../convex/lib/format";
import { addMember, asUser, createUser, createWorkspaceFor, setup } from "./helpers";

afterEach(() => {
  // no globals to restore yet; kept for consistency with other suites
});

async function seedPlans(t: ReturnType<typeof setup>) {
  await t.mutation(internal.seed.seed, {});
}

async function createAgency(t: ReturnType<typeof setup>, owner: string, name = "Bright Agency") {
  return await asUser(t, owner).mutation(api.workspaces.create, { name, kind: "agency" });
}

describe("phase 6: agency clients and workspace switcher", () => {
  test("createClient requires an agency workspace and admin or owner, creates workspace, owner membership, free subscription and optional bot", async () => {
    const t = setup();
    await seedPlans(t);
    const owner = await createUser(t, "amaka@example.com");
    const businessId = await createWorkspaceFor(t, owner, "Maison Ola");
    const agencyId = await createAgency(t, owner);
    const agencyWs = agencyId as Id<"workspaces">;
    const admin = await createUser(t, "admin@example.com");
    const editor = await createUser(t, "editor@example.com");
    const viewer = await createUser(t, "viewer@example.com");
    await addMember(t, agencyId, admin, "admin");
    await addMember(t, agencyId, editor, "editor");
    await addMember(t, agencyId, viewer, "viewer");

    await expect(
      asUser(t, owner).mutation(api.agency.createClient, {
        agencyWorkspaceId: businessId as Id<"workspaces">,
        name: "Client",
      }),
    ).rejects.toThrow(/Only an agency workspace/);
    await expect(
      asUser(t, editor).mutation(api.agency.createClient, {
        agencyWorkspaceId: agencyWs,
        name: "Client",
      }),
    ).rejects.toThrow(/permission/);
    await expect(
      asUser(t, viewer).mutation(api.agency.createClient, {
        agencyWorkspaceId: agencyWs,
        name: "Client",
      }),
    ).rejects.toThrow(/permission/);
    await expect(
      t.mutation(api.agency.createClient, { agencyWorkspaceId: agencyWs, name: "Client" }),
    ).rejects.toThrow(/Sign in/);
    await expect(
      asUser(t, owner).mutation(api.agency.createClient, {
        agencyWorkspaceId: agencyWs,
        name: "   ",
      }),
    ).rejects.toThrow(/name/);

    const created = await asUser(t, admin).mutation(api.agency.createClient, {
      agencyWorkspaceId: agencyWs,
      name: "  Ada Beauty  ",
      botName: "Ada Assistant",
    });
    expect(created.workspaceId).toBeTruthy();
    expect(created.botId).toBeTruthy();

    const state = await t.run(async (ctx) => {
      const workspace = await ctx.db.get(created.workspaceId as Id<"workspaces">);
      const membership = await ctx.db
        .query("memberships")
        .withIndex("by_workspace_user", (q) =>
          q.eq("workspaceId", created.workspaceId as Id<"workspaces">).eq("userId", admin as Id<"users">),
        )
        .unique();
      const subscription = await ctx.db
        .query("subscriptions")
        .withIndex("by_workspace", (q) => q.eq("workspaceId", created.workspaceId as Id<"workspaces">))
        .unique();
      const bot = await ctx.db.get(created.botId as Id<"bots">);
      const activity = await ctx.db.query("activity").collect();
      return { workspace, membership, subscription, bot, activity };
    });
    expect(state.workspace).toMatchObject({
      name: "Ada Beauty",
      kind: "business",
      plan: "free",
      agencyId: agencyWs,
    });
    expect(state.membership?.role).toBe("owner");
    expect(state.subscription).toMatchObject({ planKey: "free", status: "free" });
    expect(state.bot?.name).toBe("Ada Assistant");
    expect(state.bot?.workspaceId).toBe(created.workspaceId);
    expect(state.bot?.status).toBe("draft");
    expect(state.activity.some((a) => a.action === "agency.client_created")).toBe(true);

    // A client without a bot is fine.
    const bare = await asUser(t, owner).mutation(api.agency.createClient, {
      agencyWorkspaceId: agencyWs,
      name: "Tunde Foods",
    });
    expect(bare.botId).toBeNull();
  });

  test("clients grid returns bots, conversations this month and health chips; business workspaces get a non-agency state", async () => {
    const t = setup();
    await seedPlans(t);
    const owner = await createUser(t, "amaka@example.com");
    const businessId = await createWorkspaceFor(t, owner, "Maison Ola");
    const agencyId = await createAgency(t, owner);
    const agencyWs = agencyId as Id<"workspaces">;
    const editor = await createUser(t, "editor@example.com");
    await addMember(t, agencyId, editor, "editor");

    const businessView = await asUser(t, owner).query(api.agency.clients, {
      workspaceId: businessId as Id<"workspaces">,
    });
    expect(businessView).toMatchObject({ isAgency: false, clients: [] });

    const setupClient = await asUser(t, owner).mutation(api.agency.createClient, {
      agencyWorkspaceId: agencyWs,
      name: "Zeta Shop",
      botName: "Zeta Bot",
    });
    const healthyClient = await asUser(t, owner).mutation(api.agency.createClient, {
      agencyWorkspaceId: agencyWs,
      name: "Ada Beauty",
      botName: "Ada Bot",
    });
    const tundeClient = await asUser(t, owner).mutation(api.agency.createClient, {
      agencyWorkspaceId: agencyWs,
      name: "Tunde Foods",
    });
    const clientIds = [setupClient.workspaceId, healthyClient.workspaceId, tundeClient.workspaceId];

    // Give the healthy client a live bot and conversations this month; give the other one an open unanswered question.
    await t.run(async (ctx) => {
      const shopWs = healthyClient.workspaceId as Id<"workspaces">;
      await ctx.db.patch(healthyClient.botId as Id<"bots">, { status: "live" });
      const period = periodKey(Date.now(), "Africa/Lagos");
      const usage = await ctx.db
        .query("usage")
        .withIndex("by_workspace_period", (q) => q.eq("workspaceId", shopWs).eq("period", period))
        .unique();
      if (usage) await ctx.db.patch(usage._id, { conversations: 3 });

      const zetaWs = setupClient.workspaceId as Id<"workspaces">;
      await ctx.db.patch(setupClient.botId as Id<"bots">, { status: "live" });
      const bot = await ctx.db.get(setupClient.botId as Id<"bots">);
      if (bot) {
        const convId = await ctx.db.insert("conversations", {
          botId: bot._id,
          workspaceId: zetaWs,
          channel: "widget",
          visitor: { label: "Visitor" },
          status: "open",
          resolvedByBot: false,
          lastMessageAt: Date.now(),
          lastMessagePreview: "Do you deliver?",
          unreadForOwner: 0,
        });
        await ctx.db.insert("unansweredQuestions", {
          botId: bot._id,
          workspaceId: zetaWs,
          conversationId: convId,
          question: "Do you deliver?",
          status: "open",
          count: 1,
        });
      }
    });

    const grid = await asUser(t, editor).query(api.agency.clients, { workspaceId: agencyWs });
    expect(grid.isAgency).toBe(true);
    expect(grid.role).toBe("editor");
    expect(grid.clients.map((c) => c.name)).toEqual(["Ada Beauty", "Tunde Foods", "Zeta Shop"]);
    const ada = grid.clients.find((c) => c.name === "Ada Beauty")!;
    const zeta = grid.clients.find((c) => c.name === "Zeta Shop")!;
    const tunde = grid.clients.find((c) => c.name === "Tunde Foods")!;
    expect(ada).toMatchObject({
      bots: 1,
      liveBots: 1,
      conversationsThisMonth: 3,
      openUnanswered: 0,
      health: { key: "healthy", label: "Healthy" },
    });
    expect(zeta).toMatchObject({
      bots: 1,
      liveBots: 1,
      openUnanswered: 1,
      health: { key: "attention", label: "Needs attention" },
    });
    expect(tunde).toMatchObject({
      bots: 0,
      liveBots: 0,
      conversationsThisMonth: 0,
      health: { key: "setup", label: "Needs setup" },
    });
    expect(clientIds).toHaveLength(3);

    const outsider = await createUser(t, "nope@example.com");
    await expect(
      asUser(t, outsider).query(api.agency.clients, { workspaceId: agencyWs }),
    ).rejects.toThrow(/do not have access/);
    await expect(
      asUser(t, outsider).query(api.agency.clients, { workspaceId: businessId as Id<"workspaces"> }),
    ).rejects.toThrow(/do not have access/);
  });

  test("agency members can open client workspaces, listMine includes them, and switching context changes current", async () => {
    const t = setup();
    await seedPlans(t);
    const owner = await createUser(t, "amaka@example.com");
    const agencyId = await createAgency(t, owner);
    const agencyWs = agencyId as Id<"workspaces">;
    const admin = await createUser(t, "admin@example.com");
    const editor = await createUser(t, "editor@example.com");
    const outsider = await createUser(t, "nope@example.com");
    await createWorkspaceFor(t, outsider, "Other shop");
    await addMember(t, agencyId, admin, "admin");
    await addMember(t, agencyId, editor, "editor");

    const created = await asUser(t, owner).mutation(api.agency.createClient, {
      agencyWorkspaceId: agencyWs,
      name: "Ada Beauty",
      botName: "Ada Bot",
    });
    const clientWs = created.workspaceId as Id<"workspaces">;

    // The owner who created the client has an owner membership and can read its data.
    const bot = await asUser(t, owner).query(api.bots.get, { botId: created.botId as Id<"bots"> });
    expect(bot?.bot.name).toBe("Ada Bot");
    const overview = await asUser(t, owner).query(api.insights.overview, { workspaceId: clientWs });
    expect(overview.conversations).toBe(0);

    // Outsiders cannot read the client workspace.
    await expect(
      asUser(t, outsider).query(api.insights.overview, { workspaceId: clientWs }),
    ).rejects.toThrow(/do not have access/);

    // Owner and admin listMine include the client workspace.
    const ownerList = await asUser(t, owner).query(api.workspaces.listMine);
    expect(ownerList.some((w) => w._id === clientWs && w.name === "Ada Beauty")).toBe(true);
    const adminList = await asUser(t, admin).query(api.workspaces.listMine);
    expect(adminList.some((w) => w._id === clientWs)).toBe(true);

    // Switching default workspace updates workspaces.current.
    await asUser(t, owner).mutation(api.workspaces.setDefault, { workspaceId: clientWs });
    const current = await asUser(t, owner).query(api.workspaces.current);
    expect(current?.workspace._id).toBe(clientWs);
    expect(current?.workspace.agencyId).toBe(agencyWs);
    expect(current?.role).toBe("owner");
    await asUser(t, owner).mutation(api.workspaces.setDefault, { workspaceId: agencyWs });
    const back = await asUser(t, owner).query(api.workspaces.current);
    expect(back?.workspace._id).toBe(agencyWs);
    expect(back?.workspace.kind).toBe("agency");
  });
});
