import { describe, expect, test } from "vitest";
import { api, internal } from "../convex/_generated/api";
import type { Id } from "../convex/_generated/dataModel";
import { addMember, asUser, createUser, createWorkspaceFor, setup } from "./helpers";

async function seedPlans(t: ReturnType<typeof setup>) {
  await t.mutation(internal.seed.seed, {});
}

async function setPlan(t: ReturnType<typeof setup>, workspaceId: string, plan: string) {
  await t.run(async (ctx) => {
    await ctx.db.patch(workspaceId as Id<"workspaces">, { plan });
  });
}

async function makeBot(t: ReturnType<typeof setup>, owner: string, workspaceId: string, name: string) {
  const botId = await asUser(t, owner).mutation(api.bots.create, {
    workspaceId: workspaceId as never,
    name,
  });
  return botId as Id<"bots">;
}

async function seedConversation(
  t: ReturnType<typeof setup>,
  args: {
    workspaceId: Id<"workspaces">;
    botId: Id<"bots">;
    status?: "open" | "handoff" | "owner" | "resolved";
    resolvedByBot?: boolean;
    channel?: "widget" | "whatsapp" | "sandbox";
    visitor?: { name?: string; phone?: string; email?: string; label: string };
    messages: Array<{
      role: "customer" | "bot" | "owner" | "system";
      content: string;
      decision?: "answered" | "escalated";
    }>;
  },
) {
  return await t.run(async (ctx) => {
    const now = Date.now();
    const conversationId = await ctx.db.insert("conversations", {
      botId: args.botId,
      workspaceId: args.workspaceId,
      channel: args.channel ?? "widget",
      visitor: args.visitor ?? { label: "Visitor" },
      status: args.status ?? "open",
      resolvedByBot: args.resolvedByBot ?? false,
      lastMessageAt: now,
      lastMessagePreview: args.messages[args.messages.length - 1]?.content.slice(0, 120) ?? "",
      unreadForOwner: 0,
    });
    for (const message of args.messages) {
      await ctx.db.insert("messages", {
        conversationId,
        botId: args.botId,
        role: message.role,
        content: message.content,
        ...(message.decision ? { meta: { decision: message.decision } } : {}),
      });
    }
    return conversationId;
  });
}

async function createLink(
  t: ReturnType<typeof setup>,
  owner: string,
  workspaceId: Id<"workspaces">,
  opts: { botId?: Id<"bots">; expiresInDays?: number } = {},
) {
  return await asUser(t, owner).mutation(api.agency.createShareLink, {
    workspaceId,
    ...(opts.botId ? { botId: opts.botId } : {}),
    ...(opts.expiresInDays !== undefined ? { expiresInDays: opts.expiresInDays } : {}),
  });
}

describe("phase 6: public client report", () => {
  test("invalid, empty and expired tokens return null", async () => {
    const t = setup();
    await seedPlans(t);
    const owner = await createUser(t, "amaka@example.com");
    const workspaceId = await createWorkspaceFor(t, owner, "Maison Ola");

    expect(await t.query(api.agency.clientReport, { token: "" })).toBeNull();
    expect(await t.query(api.agency.clientReport, { token: "not-a-real-token" })).toBeNull();

    const link = await createLink(t, owner, workspaceId as Id<"workspaces">, { expiresInDays: 7 });
    const valid = await t.query(api.agency.clientReport, { token: link.token });
    expect(valid).not.toBeNull();
    await t.run(async (ctx) => {
      await ctx.db.patch(link.linkId as Id<"shareLinks">, { expiresAt: Date.now() - 1000 });
    });
    expect(await t.query(api.agency.clientReport, { token: link.token })).toBeNull();

    // Never-signed-in public access still works for a valid, unexpired token.
    const fresh = await createLink(t, owner, workspaceId as Id<"workspaces">);
    const publicView = await t.query(api.agency.clientReport, { token: fresh.token });
    expect(publicView?.businessName).toBe("Maison Ola");
  });

  test("returns only safe report fields, never IDs, visitor details, members or raw transcripts", async () => {
    const t = setup();
    await seedPlans(t);
    const owner = await createUser(t, "amaka@example.com");
    const workspaceId = (await createWorkspaceFor(t, owner, "Maison Ola")) as Id<"workspaces">;
    await addMember(t, workspaceId, await createUser(t, "admin@example.com"), "admin");
    await setPlan(t, workspaceId, "growth");
    const storageId = await t.run(async (ctx) =>
      ctx.storage.store(new Blob(["logo"], { type: "image/png" })),
    );
    await asUser(t, owner).mutation(api.agency.setBranding, {
      workspaceId,
      name: "Ada Beauty",
      accent: "#123456",
      logoStorageId: storageId,
    });
    const botId = await makeBot(t, owner, workspaceId, "Ada Bot");
    await seedConversation(t, {
      workspaceId,
      botId,
      status: "handoff",
      resolvedByBot: false,
      visitor: { name: "Chinwe Okafor", phone: "+2348012345678", email: "chinwe@example.com", label: "Chinwe" },
      messages: [
        { role: "customer", content: "Do you deliver to Lekki?" },
        { role: "bot", content: "Private draft answer that must not leak.", decision: "escalated" },
        { role: "owner", content: "Yes, we deliver to Lekki today." },
      ],
    });
    const link = await createLink(t, owner, workspaceId);

    const report = await t.query(api.agency.clientReport, { token: link.token });
    expect(report).not.toBeNull();
    expect(Object.keys(report!).sort()).toEqual(
      ["branding", "businessName", "period", "stats", "topQuestions"].sort(),
    );
    expect(Object.keys(report!.branding!).sort()).toEqual(["accent", "logoUrl", "name"].sort());
    expect(Object.keys(report!.period).sort()).toEqual(["days", "from", "to"].sort());
    expect(Object.keys(report!.stats).sort()).toEqual(
      ["conversations", "handedOff", "resolutionRate", "resolvedByBot"].sort(),
    );
    expect(Object.keys(report!.topQuestions[0]).sort()).toEqual(["count", "question"].sort());

    expect(report!.branding).toMatchObject({ name: "Ada Beauty", accent: "#123456" });
    expect(report!.branding?.logoUrl).toBeTruthy();
    expect(report!.stats).toEqual({
      conversations: 1,
      resolvedByBot: 0,
      handedOff: 1,
      resolutionRate: 0,
    });
    expect(report!.topQuestions).toEqual([{ question: "Do you deliver to Lekki?", count: 1 }]);

    const serialized = JSON.stringify(report);
    expect(serialized).not.toContain(workspaceId);
    expect(serialized).not.toContain(botId);
    expect(serialized).not.toContain("Chinwe");
    expect(serialized).not.toContain("+2348012345678");
    expect(serialized).not.toContain("chinwe@example.com");
    expect(serialized).not.toContain("admin@example.com");
    expect(serialized).not.toContain("Private draft answer");
    expect(serialized).not.toContain("Yes, we deliver to Lekki today");
    expect(serialized).not.toContain("amaka@example.com");
  });

  test("period stats count resolved vs handed-off, sandbox is excluded and top questions combine repeats", async () => {
    const t = setup();
    await seedPlans(t);
    const owner = await createUser(t, "amaka@example.com");
    const workspaceId = (await createWorkspaceFor(t, owner, "Maison Ola")) as Id<"workspaces">;
    const botId = await makeBot(t, owner, workspaceId, "Shop bot");

    await seedConversation(t, {
      workspaceId,
      botId,
      status: "resolved",
      resolvedByBot: true,
      messages: [
        { role: "customer", content: "How much is delivery?" },
        { role: "bot", content: "₦2,500.", decision: "answered" },
        { role: "customer", content: "  how much is   delivery?  " },
        { role: "bot", content: "₦2,500.", decision: "answered" },
      ],
    });
    await seedConversation(t, {
      workspaceId,
      botId,
      status: "handoff",
      resolvedByBot: false,
      messages: [
        { role: "customer", content: "Can I return an item?" },
        { role: "bot", content: "I'll check with the team.", decision: "escalated" },
      ],
    });
    await seedConversation(t, {
      workspaceId,
      botId,
      channel: "sandbox",
      status: "open",
      messages: [{ role: "customer", content: "Sandbox only question" }],
    });

    const link = await createLink(t, owner, workspaceId);
    const report = await t.query(api.agency.clientReport, { token: link.token });
    expect(report?.stats).toMatchObject({
      conversations: 2,
      resolvedByBot: 1,
      handedOff: 1,
      resolutionRate: 0.5,
    });
    expect(report?.topQuestions).toEqual([
      { question: "How much is delivery?", count: 2 },
      { question: "Can I return an item?", count: 1 },
    ]);
    expect(JSON.stringify(report)).not.toContain("Sandbox only question");
    expect(report?.period.days).toBe(30);
  });

  test("a bot-scoped link counts only that bot; branding falls back to the agency workspace", async () => {
    const t = setup();
    await seedPlans(t);
    const owner = await createUser(t, "amaka@example.com");
    const agencyId = (await asUser(t, owner).mutation(api.workspaces.create, {
      name: "Bright Agency",
      kind: "agency",
    })) as Id<"workspaces">;
    await setPlan(t, agencyId, "growth");
    await asUser(t, owner).mutation(api.agency.setBranding, {
      workspaceId: agencyId,
      name: "Bright Brand",
      accent: "#0A0B0C",
    });
    const client = await asUser(t, owner).mutation(api.agency.createClient, {
      agencyWorkspaceId: agencyId,
      name: "Tunde Foods",
    });
    const clientWs = client.workspaceId as Id<"workspaces">;
    await setPlan(t, clientWs, "starter");
    const botA = await makeBot(t, owner, clientWs, "Bot A");
    const botB = await makeBot(t, owner, clientWs, "Bot B");
    await seedConversation(t, {
      workspaceId: clientWs,
      botId: botA,
      status: "resolved",
      resolvedByBot: true,
      messages: [{ role: "customer", content: "Bot A question" }],
    });
    await seedConversation(t, {
      workspaceId: clientWs,
      botId: botB,
      status: "resolved",
      resolvedByBot: true,
      messages: [{ role: "customer", content: "Bot B question" }],
    });

    const all = await createLink(t, owner, clientWs);
    const allReport = await t.query(api.agency.clientReport, { token: all.token });
    expect(allReport?.stats.conversations).toBe(2);
    expect(allReport?.branding).toMatchObject({ name: "Bright Brand", accent: "#0a0b0c" });

    const onlyA = await createLink(t, owner, clientWs, { botId: botA });
    const scoped = await t.query(api.agency.clientReport, { token: onlyA.token });
    expect(scoped?.stats.conversations).toBe(1);
    expect(scoped?.topQuestions).toEqual([{ question: "Bot A question", count: 1 }]);
    expect(JSON.stringify(scoped)).not.toContain("Bot B question");
  });
});
