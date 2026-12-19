import { beforeEach, describe, expect, test } from "vitest";
import { api, internal } from "../convex/_generated/api";
import { addMember, asUser, createUser, createWorkspaceFor, setup } from "./helpers";

async function makeLiveBot(t: ReturnType<typeof setup>, owner: string, workspaceId: string, domain = "shop.example") {
  const botId = await asUser(t, owner).mutation(api.bots.create, {
    workspaceId: workspaceId as never,
    name: "Shop assistant",
  });
  await asUser(t, owner).mutation(api.facts.createManual, {
    botId: botId as never,
    statement: "Delivery within Lagos costs ₦2,500.",
    category: "delivery",
  });
  await asUser(t, owner).mutation(api.bots.updateWidget, {
    botId: botId as never,
    allowedDomains: [domain],
    showSources: true,
  });
  await asUser(t, owner).mutation(api.bots.setStatus, { botId: botId as never, status: "live" });
  return botId;
}

describe("phase 3: widget session, history, contact, heartbeat", () => {
  let t: ReturnType<typeof setup>;
  let owner: string;
  let viewer: string;
  let workspaceId: string;
  let botId: string;
  let publicKey: string;

  beforeEach(async () => {
    t = setup();
    await t.mutation(internal.seed.seed, {});
    owner = await createUser(t, "amaka@example.com");
    viewer = await createUser(t, "chi@example.com");
    workspaceId = await createWorkspaceFor(t, owner, "Maison Ola");
    botId = await makeLiveBot(t, owner, workspaceId);
    await addMember(t, workspaceId, viewer, "viewer");
    const bot = await t.run(async (ctx) => ctx.db.get(botId as never));
    publicKey = (bot as { publicKey: string }).publicKey;
    delete process.env.ANTHROPIC_API_KEY;
    delete process.env.RESEND_API_KEY;
    delete process.env.SITE_URL;
  });

  test("widget session only starts for a live bot on an allowed origin", async () => {
    const bot = await asUser(t, owner).query(api.bots.get, { botId: botId as never });
    expect(bot?.bot.status).toBe("live");
    await expect(
      t.mutation(internal.widgetInternal.createSession, { publicKey, origin: "https://evil.example" }),
    ).rejects.toThrow(/not allowed/);
    const ok = await t.mutation(internal.widgetInternal.createSession, {
      publicKey,
      origin: "https://shop.example",
    });
    expect(ok.token).toMatch(/^ws_/);
    const history = await t.query(api.widget.history, { token: ok.token });
    expect(history?.conversation.status).toBe("open");
    expect(history?.config.accent).toBeTruthy();
    expect(history?.config.showSources).toBe(true);

    await asUser(t, owner).mutation(api.bots.setStatus, { botId: botId as never, status: "paused" });
    await expect(
      t.mutation(internal.widgetInternal.createSession, { publicKey, origin: "https://shop.example" }),
    ).rejects.toThrow(/not live/);
  });

  test("history with a bad token returns null", async () => {
    expect(await t.query(api.widget.history, { token: "ws_missing" })).toBeNull();
  });

  test("widget send without AI keys escalates plainly, records unanswered, and notifies owners", async () => {
    const { token, conversationId } = await t.mutation(internal.widgetInternal.createSession, {
      publicKey,
      origin: "https://shop.example",
    });
    const result = await t.action(api.widget.send, { token, text: "Do you deliver to Abuja?" });
    expect(result.ok).toBe(true);
    expect(result.decision).toBe("escalated");
    const history = await t.query(api.widget.history, { token });
    expect(history?.conversation.status).toBe("handoff");
    const contents = history?.messages.map((m) => m.content) ?? [];
    expect(contents).toContain("Do you deliver to Abuja?");
    expect(contents.some((c) => /check with the team/i.test(c))).toBe(true);
    expect(contents.some((c) => /not configured/i.test(c))).toBe(false);
    const unanswered = await asUser(t, owner).query(api.unanswered.list, { botId: botId as never });
    expect(unanswered).toHaveLength(1);
    expect(unanswered[0].question).toBe("Do you deliver to Abuja?");
    const notifications = await t.run(async (ctx) => ctx.db.query("notifications").collect());
    expect(notifications.some((n) => n.type === "handoff" && n.href === `/app/inbox/${conversationId}`)).toBe(true);
  });

  test("widget send rejects bad tokens, empty text, and messages while the owner has taken over", async () => {
    expect(await t.action(api.widget.send, { token: "ws_nope", text: "hi" })).toMatchObject({ ok: false });
    const { token, conversationId } = await t.mutation(internal.widgetInternal.createSession, {
      publicKey,
      origin: "https://shop.example",
    });
    expect(await t.action(api.widget.send, { token, text: "   " })).toMatchObject({ ok: false });
    await t.run(async (ctx) => {
      await ctx.db.patch(conversationId, { status: "handoff" });
    });
    const before = await t.run(async (ctx) => ctx.db.query("messages").collect());
    const result = await t.action(api.widget.send, { token, text: "Are you there?" });
    expect(result).toMatchObject({ ok: true, decision: "owner" });
    const after = await t.run(async (ctx) => ctx.db.query("messages").collect());
    expect(after.length).toBe(before.length + 1);
    expect(after[after.length - 1]).toMatchObject({ role: "customer", content: "Are you there?" });
    const history = await t.query(api.widget.history, { token });
    expect(history?.conversation.status).toBe("handoff");
  });

  test("widget send is rate limited per session", async () => {
    const { token } = await t.mutation(internal.widgetInternal.createSession, {
      publicKey,
      origin: "https://shop.example",
    });
    let limited = false;
    for (let i = 0; i < 15; i++) {
      const result = await t.action(api.widget.send, { token, text: `message ${i}` });
      if (!result.ok && /too fast/i.test(result.error ?? "")) {
        limited = true;
        break;
      }
    }
    expect(limited).toBe(true);
  });

  test("captureContact validates input, updates the visitor, and creates one lead", async () => {
    const { token, conversationId } = await t.mutation(internal.widgetInternal.createSession, {
      publicKey,
      origin: "https://shop.example",
    });
    expect(await t.mutation(api.widget.captureContact, { token, name: "Ada" })).toMatchObject({ ok: false });
    expect(
      await t.mutation(api.widget.captureContact, { token, email: "not-an-email" }),
    ).toMatchObject({ ok: false });
    expect(
      await t.mutation(api.widget.captureContact, { token, name: "Ada", phone: "08012345678" }),
    ).toMatchObject({ ok: true });
    expect(
      await t.mutation(api.widget.captureContact, { token, name: "Ada Okafor", email: "ada@example.com" }),
    ).toMatchObject({ ok: true });
    const conversation = await t.run(async (ctx) => ctx.db.get(conversationId));
    expect(conversation?.visitor).toMatchObject({ name: "Ada Okafor", phone: "08012345678", email: "ada@example.com" });
    const leads = await t.run(async (ctx) => ctx.db.query("leads").collect());
    expect(leads).toHaveLength(1);
    expect(leads[0]).toMatchObject({ conversationId, name: "Ada Okafor", email: "ada@example.com" });
  });

  test("heartbeat records the domain that loaded the widget", async () => {
    expect(await t.mutation(api.widget.heartbeat, { publicKey, domain: "https://www.Shop.example/path" })).toEqual({
      ok: true,
    });
    const bot = await t.run(async (ctx) => ctx.db.get(botId as never));
    expect((bot as { widget: { lastSeenDomain: string } }).widget.lastSeenDomain).toBe("shop.example");
    expect((bot as { widget: { lastSeenAt: number } }).widget.lastSeenAt).toBeGreaterThan(0);
    expect(await t.mutation(api.widget.heartbeat, { publicKey: "pk_missing", domain: "shop.example" })).toEqual({
      ok: false,
    });
  });
});

describe("phase 3: inbox conversations, takeover, reply and learn", () => {
  let t: ReturnType<typeof setup>;
  let owner: string;
  let outsider: string;
  let viewer: string;
  let workspaceId: string;
  let botId: string;
  let publicKey: string;

  beforeEach(async () => {
    t = setup();
    await t.mutation(internal.seed.seed, {});
    owner = await createUser(t, "amaka@example.com");
    outsider = await createUser(t, "bob@example.com");
    viewer = await createUser(t, "chi@example.com");
    workspaceId = await createWorkspaceFor(t, owner, "Maison Ola");
    botId = await makeLiveBot(t, owner, workspaceId);
    await addMember(t, workspaceId, viewer, "viewer");
    publicKey = ((await t.run(async (ctx) => ctx.db.get(botId as never))) as { publicKey: string }).publicKey;
    delete process.env.ANTHROPIC_API_KEY;
  });

  async function startEscalated() {
    const { token, conversationId } = await t.mutation(internal.widgetInternal.createSession, {
      publicKey,
      origin: "https://shop.example",
    });
    await t.action(api.widget.send, { token, text: "Can I pay on delivery?" });
    return { token, conversationId };
  }

  test("conversation queries are scoped to workspace members and viewers cannot act", async () => {
    const { conversationId } = await startEscalated();
    await expect(
      asUser(t, outsider).query(api.conversations.list, {
        workspaceId: workspaceId as never,
        paginationOpts: { numItems: 20, cursor: null },
      }),
    ).rejects.toThrow(/access/);
    await expect(asUser(t, outsider).query(api.conversations.get, { conversationId })).rejects.toThrow(/access/);
    await expect(asUser(t, outsider).query(api.conversations.messages, { conversationId })).rejects.toThrow(/access/);
    const list = await asUser(t, viewer).query(api.conversations.list, {
      workspaceId: workspaceId as never,
      paginationOpts: { numItems: 20, cursor: null },
    });
    expect(list.page).toHaveLength(1);
    expect(list.page[0].status).toBe("handoff");
    const got = await asUser(t, viewer).query(api.conversations.get, { conversationId });
    expect(got?.role).toBe("viewer");
    await expect(asUser(t, viewer).mutation(api.conversations.takeOver, { conversationId })).rejects.toThrow(/permission/);
    await expect(asUser(t, viewer).mutation(api.conversations.ownerReply, { conversationId, content: "Yes" })).rejects.toThrow(/permission/);
    await expect(asUser(t, viewer).mutation(api.conversations.handBack, { conversationId })).rejects.toThrow(/permission/);
    await expect(asUser(t, viewer).mutation(api.conversations.resolve, { conversationId })).rejects.toThrow(/permission/);
    await expect(
      asUser(t, viewer).mutation(api.conversations.updateContact, { conversationId, name: "No" }),
    ).rejects.toThrow(/permission/);
    await expect(asUser(t, viewer).mutation(api.bots.generateLogoUploadUrl, { botId: botId as never })).rejects.toThrow(
      /permission/,
    );
    await expect(
      asUser(t, outsider).query(api.unanswered.listByWorkspace, { workspaceId: workspaceId as never }),
    ).rejects.toThrow(/access/);
    const open = await asUser(t, viewer).query(api.unanswered.listByWorkspace, { workspaceId: workspaceId as never });
    expect(open).toHaveLength(1);
    expect(open[0].question).toBe("Can I pay on delivery?");
  });

  test("needsCount and list filters return the right conversations", async () => {
    const first = await startEscalated();
    const { conversationId: second } = await t.mutation(internal.widgetInternal.createSession, {
      publicKey,
      origin: "https://shop.example",
    });
    expect(await asUser(t, owner).query(api.conversations.needsCount, { workspaceId: workspaceId as never })).toBe(1);
    const needs = await asUser(t, owner).query(api.conversations.list, {
      workspaceId: workspaceId as never,
      filter: "needs",
      paginationOpts: { numItems: 20, cursor: null },
    });
    expect(needs.page.map((c) => c._id)).toEqual([first.conversationId]);
    await asUser(t, owner).mutation(api.conversations.resolve, { conversationId: second });
    const resolved = await asUser(t, owner).query(api.conversations.list, {
      workspaceId: workspaceId as never,
      filter: "resolved",
      paginationOpts: { numItems: 20, cursor: null },
    });
    expect(resolved.page.map((c) => c._id)).toContain(second);
    const searched = await asUser(t, owner).query(api.conversations.list, {
      workspaceId: workspaceId as never,
      search: "delivery",
      paginationOpts: { numItems: 20, cursor: null },
    });
    expect(searched.page).toHaveLength(0);
    await asUser(t, owner).mutation(api.conversations.updateContact, {
      conversationId: first.conversationId,
      name: "Ada Okafor",
    });
    const found = await asUser(t, owner).query(api.conversations.list, {
      workspaceId: workspaceId as never,
      search: "ada",
      paginationOpts: { numItems: 20, cursor: null },
    });
    expect(found.page.map((c) => c._id)).toEqual([first.conversationId]);
  });

  test("takeover pauses the bot, hand back resumes, resolve closes the chat", async () => {
    const { token, conversationId } = await startEscalated();
    await asUser(t, owner).mutation(api.conversations.markRead, { conversationId });
    const read = await t.run(async (ctx) => ctx.db.get(conversationId));
    expect((read as { unreadForOwner: number }).unreadForOwner).toBe(0);
    await asUser(t, owner).mutation(api.conversations.takeOver, { conversationId });
    let conv = await t.run(async (ctx) => ctx.db.get(conversationId));
    expect((conv as { status: string }).status).toBe("owner");
    let msgs = await asUser(t, owner).query(api.conversations.messages, { conversationId });
    expect(msgs?.some((m) => m.role === "system" && /took over/i.test(m.content))).toBe(true);
    const paused = await t.action(api.widget.send, { token, text: "Hello?" });
    expect(paused).toMatchObject({ ok: true, decision: "owner" });
    msgs = await asUser(t, owner).query(api.conversations.messages, { conversationId });
    expect(msgs?.[msgs.length - 1]).toMatchObject({ role: "customer", content: "Hello?" });

    await asUser(t, owner).mutation(api.conversations.handBack, { conversationId });
    conv = await t.run(async (ctx) => ctx.db.get(conversationId));
    expect((conv as { status: string }).status).toBe("open");
    await asUser(t, owner).mutation(api.conversations.resolve, { conversationId });
    conv = await t.run(async (ctx) => ctx.db.get(conversationId));
    expect((conv as { status: string }).status).toBe("resolved");
    await expect(
      asUser(t, owner).mutation(api.conversations.takeOver, { conversationId }),
    ).rejects.toThrow(/Reopen/);
    await expect(
      asUser(t, owner).mutation(api.conversations.handBack, { conversationId }),
    ).rejects.toThrow(/Reopen/);
  });

  test("owner reply with Remember this answer creates a confirmed learned fact and closes the question", async () => {
    const { conversationId } = await startEscalated();
    await asUser(t, owner).mutation(api.conversations.takeOver, { conversationId });
    const result = await asUser(t, owner).mutation(api.conversations.ownerReply, {
      conversationId,
      content: "Yes, you can pay on delivery in Lagos.",
      remember: true,
    });
    expect(result.factId).toBeTruthy();
    const fact = await t.run(async (ctx) => ctx.db.get(result.factId as never));
    expect(fact).toMatchObject({
      status: "confirmed",
      origin: "learned",
      category: "other",
      statement: "Yes, you can pay on delivery in Lagos.",
    });
    const source = await t.run(async (ctx) => ctx.db.get((fact as { sourceId: string }).sourceId as never));
    expect(source).toMatchObject({ kind: "learned", group: "learned" });
    const unanswered = await asUser(t, owner).query(api.unanswered.list, { botId: botId as never });
    expect(unanswered).toHaveLength(0);
    const msgs = await asUser(t, owner).query(api.conversations.messages, { conversationId });
    expect(msgs?.[msgs.length - 1]).toMatchObject({ role: "owner", content: "Yes, you can pay on delivery in Lagos." });
    const activity = await t.run(async (ctx) => ctx.db.query("activity").collect());
    expect(activity.some((a) => a.action === "fact.learned" && a.targetId === result.factId)).toBe(true);
  });

  test("owner reply without Remember does not create a fact", async () => {
    const { conversationId } = await startEscalated();
    await asUser(t, owner).mutation(api.conversations.takeOver, { conversationId });
    const before = await t.run(async (ctx) => (await ctx.db.query("facts").collect()).length);
    const result = await asUser(t, owner).mutation(api.conversations.ownerReply, {
      conversationId,
      content: "We are closed now.",
      remember: false,
    });
    expect(result.factId).toBeUndefined();
    const after = await t.run(async (ctx) => (await ctx.db.query("facts").collect()).length);
    expect(after).toBe(before);
  });

  test("notifications mark all read is scoped to the signed-in user", async () => {
    await startEscalated();
    expect(await asUser(t, owner).query(api.notifications.unreadCount, { workspaceId: workspaceId as never })).toBe(1);
    await asUser(t, owner).mutation(api.notifications.markAllRead, { workspaceId: workspaceId as never });
    expect(await asUser(t, owner).query(api.notifications.unreadCount, { workspaceId: workspaceId as never })).toBe(0);
    await expect(
      asUser(t, outsider).query(api.notifications.list, { workspaceId: workspaceId as never }),
    ).rejects.toThrow(/access/);
  });

  test("handoff email reports Not configured without changing the handoff", async () => {
    const { conversationId } = await startEscalated();
    const result = await t.action(internal.handoffEmail.sendHandoffEmail, {
      workspaceId: workspaceId as never,
      botId: botId as never,
      conversationId,
      question: "Can I pay on delivery?",
    });
    expect(result).toEqual({ sent: false, reason: "Email is not configured." });
  });

  test("unanswered answer stores the chosen category", async () => {
    const { conversationId } = await t.mutation(internal.widgetInternal.createSession, {
      publicKey,
      origin: "https://shop.example",
    });
    const questionId = await t.mutation(internal.unanswered.record, {
      botId: botId as never,
      workspaceId: workspaceId as never,
      conversationId,
      question: "Can I pay on delivery?",
    });
    const factId = await asUser(t, owner).mutation(api.unanswered.answer, {
      questionId,
      answer: "You can pay on delivery in Lagos.",
      category: "payments",
    });
    const fact = await t.run(async (ctx) => ctx.db.get(factId as never));
    expect(fact).toMatchObject({ category: "payments", origin: "learned", status: "confirmed" });
  });
});
