import { beforeEach, describe, expect, test } from "vitest";
import { api, internal } from "../convex/_generated/api";
import { periodKey } from "../convex/lib/format";
import { addMember, asUser, createUser, createWorkspaceFor, setup } from "./helpers";

describe("phase 2: sandbox, interview, unanswered, quota", () => {
  let t: ReturnType<typeof setup>;
  let owner: string;
  let outsider: string;
  let viewer: string;
  let workspaceId: string;
  let botId: string;

  beforeEach(async () => {
    t = setup();
    await t.mutation(internal.seed.seed, {});
    owner = await createUser(t, "amaka@example.com");
    outsider = await createUser(t, "bob@example.com");
    viewer = await createUser(t, "chi@example.com");
    workspaceId = await createWorkspaceFor(t, owner, "Maison Ola");
    botId = await asUser(t, owner).mutation(api.bots.create, {
      workspaceId: workspaceId as never,
      name: "Maison Ola Assistant",
      templateKey: "fashion",
    });
    await addMember(t, workspaceId, viewer, "viewer");
    delete process.env.ANTHROPIC_API_KEY;
    delete process.env.EMBEDDINGS_API_KEY;
  });

  test("sandbox thread and cases require bot access", async () => {
    await expect(asUser(t, outsider).query(api.sandbox.thread, { botId: botId as never })).rejects.toThrow(/access/);
    await expect(asUser(t, outsider).query(api.sandbox.cases, { botId: botId as never })).rejects.toThrow(/access/);
    const thread = await asUser(t, viewer).query(api.sandbox.thread, { botId: botId as never });
    expect(thread.messages).toHaveLength(0);
  });

  test("viewer can read cases but cannot save or delete them", async () => {
    await expect(
      asUser(t, viewer).mutation(api.sandbox.saveCase, { botId: botId as never, question: "How much is delivery?" }),
    ).rejects.toThrow(/permission/);
    const caseId = await asUser(t, owner).mutation(api.sandbox.saveCase, {
      botId: botId as never,
      question: "How much is delivery to Ikeja?",
      expectContains: ["₦"],
      expectEscalation: false,
    });
    const list = await asUser(t, viewer).query(api.sandbox.cases, { botId: botId as never });
    expect(list).toHaveLength(1);
    expect(list[0].question).toBe("How much is delivery to Ikeja?");
    await expect(asUser(t, viewer).mutation(api.sandbox.deleteCase, { caseId })).rejects.toThrow(/permission/);
    await asUser(t, owner).mutation(api.sandbox.deleteCase, { caseId });
    expect(await asUser(t, owner).query(api.sandbox.cases, { botId: botId as never })).toHaveLength(0);
  });

  test("sandbox ask rejects signed-out users and reports AI not configured as a message", async () => {
    await expect(
      t.action(api.sandbox.ask, { botId: botId as never, question: "Do you deliver?" }),
    ).rejects.toThrow(/Sign in/);
    const result = await asUser(t, owner).action(api.sandbox.ask, {
      botId: botId as never,
      question: "Do you deliver to Ikeja?",
    });
    expect(result.answer).toMatch(/AI is not configured/);
    const thread = await asUser(t, owner).query(api.sandbox.thread, { botId: botId as never });
    expect(thread.messages).toHaveLength(2);
    expect(thread.messages[0]).toMatchObject({ role: "customer", content: "Do you deliver to Ikeja?" });
    expect(thread.messages[1].content).toMatch(/AI is not configured/);
    const workspace = await t.run(async (ctx) => ctx.db.get(workspaceId as never));
    expect((workspace as { setup: { tested: boolean } }).setup.tested).toBe(false);
  });

  test("interview thread starts with a question and skipTopic moves to an uncovered topic", async () => {
    const thread = await asUser(t, viewer).query(api.interview.thread, { botId: botId as never });
    expect(thread.messages).toHaveLength(0);
    expect(thread.firstQuestion).not.toBeNull();
    expect(thread.coverage.pricing).toBe(false);
    await expect(
      asUser(t, viewer).mutation(api.interview.skipTopic, { botId: botId as never, category: "pricing" }),
    ).rejects.toThrow(/permission/);
    const firstCategory = thread.firstQuestion?.category;
    await asUser(t, owner).mutation(api.interview.skipTopic, {
      botId: botId as never,
      category: firstCategory as string,
    });
    const after = await asUser(t, owner).query(api.interview.thread, { botId: botId as never });
    expect(after.messages).toHaveLength(1);
    expect(after.messages[0].role).toBe("parley");
    expect(after.messages[0].category).not.toBe(firstCategory);
  });

  test("interview answer requires AI configuration and editor role", async () => {
    await expect(
      asUser(t, viewer).action(api.interview.answer, { botId: botId as never, content: "Delivery is ₦2,500." }),
    ).rejects.toThrow(/permission/);
    await expect(
      asUser(t, owner).action(api.interview.answer, { botId: botId as never, content: "Delivery is ₦2,500." }),
    ).rejects.toThrow(/AI is not configured/);
  });

  test("unanswered questions dedupe by text, and answering saves a confirmed fact", async () => {
    const conversationId = await t.run(async (ctx) =>
      ctx.db.insert("conversations", {
        botId: botId as never,
        workspaceId: workspaceId as never,
        channel: "widget",
        visitor: { label: "Test customer" },
        status: "handoff",
        resolvedByBot: false,
        lastMessageAt: Date.now(),
        lastMessagePreview: "Do you ship to Abuja?",
        unreadForOwner: 1,
      }),
    );
    const firstId = await t.mutation(internal.unanswered.record, {
      botId: botId as never,
      workspaceId: workspaceId as never,
      conversationId: conversationId as never,
      question: "Do you ship to Abuja?",
    });
    await t.mutation(internal.unanswered.record, {
      botId: botId as never,
      workspaceId: workspaceId as never,
      conversationId: conversationId as never,
      question: "do you ship to abuja?",
    });
    const open = await asUser(t, viewer).query(api.unanswered.list, { botId: botId as never });
    expect(open).toHaveLength(1);
    expect(open[0].count).toBe(2);
    expect(await asUser(t, viewer).query(api.unanswered.workspaceOpenCount, { workspaceId: workspaceId as never })).toBe(1);

    await expect(
      asUser(t, viewer).mutation(api.unanswered.answer, { questionId: firstId, answer: "Yes, ₦4,000." }),
    ).rejects.toThrow(/permission/);
    const factId = await asUser(t, owner).mutation(api.unanswered.answer, {
      questionId: firstId,
      answer: "Delivery to Abuja costs ₦4,000 and takes 3 working days.",
    });
    const fact = await t.run(async (ctx) => ctx.db.get(factId as never));
    expect(fact).toMatchObject({ status: "confirmed", origin: "learned", statement: "Delivery to Abuja costs ₦4,000 and takes 3 working days." });
    expect(await asUser(t, owner).query(api.unanswered.list, { botId: botId as never })).toHaveLength(0);
    expect(await asUser(t, owner).query(api.unanswered.workspaceOpenCount, { workspaceId: workspaceId as never })).toBe(0);
  });

  test("dismissing an unanswered question requires editor permission", async () => {
    const conversationId = await t.run(async (ctx) =>
      ctx.db.insert("conversations", {
        botId: botId as never,
        workspaceId: workspaceId as never,
        channel: "widget",
        visitor: { label: "Test customer" },
        status: "handoff",
        resolvedByBot: false,
        lastMessageAt: Date.now(),
        lastMessagePreview: "x",
        unreadForOwner: 1,
      }),
    );
    const questionId = await t.mutation(internal.unanswered.record, {
      botId: botId as never,
      workspaceId: workspaceId as never,
      conversationId: conversationId as never,
      question: "Can I pay on delivery?",
    });
    await expect(asUser(t, viewer).mutation(api.unanswered.dismiss, { questionId })).rejects.toThrow(/permission/);
    await asUser(t, owner).mutation(api.unanswered.dismiss, { questionId });
    expect(await asUser(t, owner).query(api.unanswered.list, { botId: botId as never })).toHaveLength(0);
  });

  test("quota cap escalates with a plain message and notifies owners", async () => {
    const workspace = await t.run(async (ctx) => ctx.db.get(workspaceId as never));
    const period = periodKey(Date.now(), (workspace as { timezone: string }).timezone);
    await t.run(async (ctx) => {
      const existing = await ctx.db
        .query("usage")
        .withIndex("by_workspace_period", (q) => q.eq("workspaceId", workspaceId as never).eq("period", period))
        .first();
      if (existing) {
        await ctx.db.patch(existing._id, { conversations: 100000 });
      } else {
        await ctx.db.insert("usage", {
          workspaceId: workspaceId as never,
          period,
          conversations: 100000,
          pagesCrawled: 0,
          tokensIn: 0,
          tokensOut: 0,
        });
      }
    });
    const result = await t.action(internal.answer.respond, {
      botId: botId as never,
      question: "Do you deliver to Ikeja?",
    });
    expect(result.decision).toBe("escalated");
    expect(result.reasons).toContain("quota");
    expect(result.answer.length).toBeGreaterThan(10);
    const notifications = await t.run(async (ctx) => ctx.db.query("notifications").collect());
    expect(notifications.some((n) => n.type === "quota" && n.userId === owner)).toBe(true);
  });

  test("respond escalates when no facts clear the gate without AI", async () => {
    await expect(
      t.action(internal.answer.respond, { botId: botId as never, question: "Do you deliver to Ikeja?" }),
    ).rejects.toThrow(/AI is not configured/);
  });
});
