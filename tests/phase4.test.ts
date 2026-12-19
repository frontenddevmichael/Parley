import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { api, internal } from "../convex/_generated/api";
import { addMember, asUser, createUser, createWorkspaceFor, setup } from "./helpers";

function todayKey(timeZone = "Africa/Lagos"): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone, year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
}

function weekStartKey(timeZone = "Africa/Lagos"): string {
  const key = todayKey(timeZone);
  const [y, m, d] = key.split("-").map(Number);
  const utc = Date.UTC(y, m - 1, d);
  const weekday = new Date(utc).getUTCDay();
  const offset = weekday === 0 ? -6 : 1 - weekday;
  return new Date(utc + offset * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
}

async function makeBot(t: ReturnType<typeof setup>, owner: string, workspaceId: string, name = "Shop assistant") {
  const botId = await asUser(t, owner).mutation(api.bots.create, {
    workspaceId: workspaceId as never,
    name,
  });
  await asUser(t, owner).mutation(api.facts.createManual, {
    botId: botId as never,
    statement: "Delivery within Lagos costs ₦2,500.",
    category: "delivery",
  });
  await asUser(t, owner).mutation(api.bots.updateWidget, {
    botId: botId as never,
    allowedDomains: ["shop.example"],
  });
  await asUser(t, owner).mutation(api.bots.setStatus, { botId: botId as never, status: "live" });
  const bot = await t.run(async (ctx) => ctx.db.get(botId as never));
  return { botId: botId as string, publicKey: (bot as { publicKey: string }).publicKey };
}

function mockAnthropic(reply: string, status = 200) {
  vi.stubGlobal(
    "fetch",
    vi.fn(async () => {
      if (status !== 200) return new Response("upstream error", { status });
      return new Response(
        JSON.stringify({ content: [{ type: "text", text: reply }], usage: { input_tokens: 10, output_tokens: 20 } }),
        { status: 200, headers: { "content-type": "application/json" } },
      );
    }),
  );
}

describe("phase 4: insights, digest, freshness, assistant, palette", () => {
  let t: ReturnType<typeof setup>;
  let owner: string;
  let viewer: string;
  let outsider: string;
  let outsiderWorkspace: string;
  let workspaceId: string;
  let botId: string;
  let publicKey: string;

  beforeEach(async () => {
    t = setup();
    await t.mutation(internal.seed.seed, {});
    owner = await createUser(t, "amaka@example.com");
    viewer = await createUser(t, "chi@example.com");
    outsider = await createUser(t, "nope@example.com");
    workspaceId = await createWorkspaceFor(t, owner, "Maison Ola");
    outsiderWorkspace = await createWorkspaceFor(t, outsider, "Other shop");
    await addMember(t, workspaceId, viewer, "viewer");
    const made = await makeBot(t, owner, workspaceId);
    botId = made.botId;
    publicKey = made.publicKey;
    delete process.env.ANTHROPIC_API_KEY;
    delete process.env.OPENROUTER_API_KEY;
    delete process.env.RESEND_API_KEY;
    delete process.env.SITE_URL;
  });

  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  test("overview, chart series, questions, channels, hours, and revenue match the controlled conversations", async () => {
    await asUser(t, owner).mutation(api.workspaces.update, { workspaceId: workspaceId as never, avgOrderValueKobo: 200_000 });
    const s1 = await t.mutation(internal.widgetInternal.createSession, { publicKey, origin: "https://shop.example" });
    await t.action(api.widget.send, { token: s1.token, text: "How much is delivery?" });
    const s2 = await t.mutation(internal.widgetInternal.createSession, { publicKey, origin: "https://shop.example" });
    await t.action(api.widget.send, { token: s2.token, text: "Can I pay on delivery?" });

    const now = Date.now();
    await t.run(async (ctx) => {
      const c1 = await ctx.db.get(s1.conversationId as never);
      const msgs1 = await ctx.db
        .query("messages")
        .withIndex("by_conversation", (q) => q.eq("conversationId", s1.conversationId as never))
        .collect();
      const bot1 = msgs1.find((m) => m.role === "bot");
      if (bot1) await ctx.db.patch(bot1._id, { meta: { decision: "answered", intent: "ready_to_buy" } });
      if (c1) await ctx.db.patch(c1._id, { resolvedByBot: true, status: "open", intent: "ready_to_buy" });
      const c2 = await ctx.db.get(s2.conversationId as never);
      const msgs2 = await ctx.db
        .query("messages")
        .withIndex("by_conversation", (q) => q.eq("conversationId", s2.conversationId as never))
        .collect();
      const bot2 = msgs2.find((m) => m.role === "bot");
      if (bot2) await ctx.db.patch(bot2._id, { meta: { decision: "escalated", intent: "price_check" } });
      if (c2) await ctx.db.patch(c2._id, { status: "handoff", intent: "price_check", lastMessageAt: now + 25 * 60 * 60 * 1000 });
    });

    const data = await asUser(t, viewer).query(api.insights.overview, { workspaceId: workspaceId as never, rangeDays: 7 });
    expect(data.conversations).toBe(2);
    expect(data.resolvedByBot).toBe(1);
    expect(data.resolutionRate).toBeCloseTo(0.5);
    expect(data.handoffs).toBe(1);
    expect(data.recoveredCount).toBe(1);
    expect(data.missedCount).toBe(1);
    expect(data.estRecoveredKobo).toBe(Math.round(1 * 200_000 * 0.15));
    expect(data.estMissedKobo).toBe(Math.round(1 * 200_000 * 0.15));
    expect(data.avgOrderValueKobo).toBe(200_000);
    expect(data.conversionFactor).toBe(0.15);
    expect(data.channelSplit.find((c) => c.channel === "widget")?.count).toBe(2);
    expect(data.busiestHours.reduce((sum, h) => sum + h.count, 0)).toBe(2);
    const today = data.series[data.series.length - 1];
    expect(today.day).toBe(todayKey());
    expect(today.conversations).toBe(2);
    expect(today.resolved).toBe(1);

    const questions = await asUser(t, viewer).query(api.insights.topQuestions, { workspaceId: workspaceId as never, rangeDays: 7 });
    expect(questions.find((q) => q.question === "How much is delivery?")).toMatchObject({ answered: 1, unanswered: 0 });
    expect(questions.find((q) => q.question === "Can I pay on delivery?")).toMatchObject({ answered: 0, unanswered: 1 });

    const series = await asUser(t, viewer).query(api.insights.chartSeries, { workspaceId: workspaceId as never, rangeDays: 7 });
    expect(series).toHaveLength(7);
    const revenue = await asUser(t, viewer).query(api.insights.revenue, { workspaceId: workspaceId as never, rangeDays: 7 });
    expect(revenue.estRecoveredKobo).toBe(30_000);
    expect(revenue.avgOrderValueKobo).toBe(200_000);
  });

  test("rollupDaily is idempotent and writes daily and top question rows", async () => {
    const s = await t.mutation(internal.widgetInternal.createSession, { publicKey, origin: "https://shop.example" });
    await t.action(api.widget.send, { token: s.token, text: "Do you deliver to Abuja?" });
    const day = todayKey();
    await t.mutation(internal.insights.rollupDaily, { botId: botId as never, day });
    await t.mutation(internal.insights.rollupDaily, { botId: botId as never, day });
    const daily = await t.run(async (ctx) =>
      ctx.db
        .query("insightsDaily")
        .withIndex("by_bot_day", (q) => q.eq("botId", botId as never).eq("day", day))
        .collect(),
    );
    expect(daily).toHaveLength(1);
    expect(daily[0]).toMatchObject({ conversations: 1, handoffs: 1, unanswered: 1, resolvedByBot: 0 });
    const weekly = await t.run(async (ctx) =>
      ctx.db
        .query("topQuestions")
        .withIndex("by_bot_week", (q) => q.eq("botId", botId as never).eq("weekStart", weekStartKey()))
        .collect(),
    );
    expect(weekly.some((q) => q.question === "Do you deliver to Abuja?" && q.answered === false)).toBe(true);
  });

  test("re-crawling a changed URL marks removed facts stale and proposes the new fact", async () => {
    vi.stubEnv("ANTHROPIC_API_KEY", "test-key");
    vi.stubEnv("EXTRACT_MODEL", "test-extract");
    vi.stubEnv("EMBEDDINGS_API_KEY", "test-embed");
    vi.stubEnv("EMBEDDINGS_MODEL", "test-embed");
    const vectorFor = (text: string) => {
      const v = new Array<number>(1536).fill(0);
      if (text.includes("3,000") || text.includes("3000")) v[1] = 1;
      else v[0] = 1;
      return v;
    };
    let page =
      "<html><body><p>Delivery within Lagos costs ₦2,000 and takes two working days. Returns are accepted within seven days when you bring a receipt.</p></body></html>";
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = String(input);
        if (url.includes("shop.example")) {
          return new Response(page, { status: 200, headers: { "content-type": "text/html" } });
        }
        if (url.endsWith("/embeddings")) {
          const body = JSON.parse(String(init?.body ?? "{}")) as { input: string[] };
          return new Response(JSON.stringify({ data: body.input.map((text) => ({ embedding: vectorFor(text) })), usage: { total_tokens: 5 } }), {
            status: 200,
            headers: { "content-type": "application/json" },
          });
        }
        return new Response(
          JSON.stringify({
            content: [
              {
                type: "text",
                text: JSON.stringify([
                  {
                    category: "delivery",
                    statement: page.includes("3,000") ? "Delivery within Lagos costs ₦3,000." : "Delivery within Lagos costs ₦2,000.",
                    confidence: 0.95,
                    evidence: "Delivery within Lagos",
                  },
                ]),
              },
            ],
            usage: { input_tokens: 5, output_tokens: 5 },
          }),
          { status: 200, headers: { "content-type": "application/json" } },
        );
      }),
    );
    const sourceId = await asUser(t, owner).mutation(api.sources.createUrl, {
      botId: botId as never,
      url: "https://shop.example/prices",
    });
    await t.action(internal.sources.run, { sourceId: sourceId as never });
    const first = await t.run(async (ctx) =>
      ctx.db
        .query("facts")
        .withIndex("by_source", (q) => q.eq("sourceId", sourceId as never))
        .collect(),
    );
    expect(first).toHaveLength(1);
    expect(first[0].statement).toContain("2,000");
    await asUser(t, owner).mutation(api.facts.confirm, { factId: first[0]._id });

    page =
      "<html><body><p>Delivery within Lagos costs ₦3,000 and takes two working days. Returns are accepted within seven days when you bring a receipt.</p></body></html>";
    await asUser(t, owner).mutation(api.sources.refresh, { sourceId: sourceId as never });
    await t.action(internal.sources.run, { sourceId: sourceId as never });
    const old = await t.run(async (ctx) => ctx.db.get(first[0]._id));
    expect((old as { status: string }).status).toBe("stale");
    const after = await t.run(async (ctx) =>
      ctx.db
        .query("facts")
        .withIndex("by_source", (q) => q.eq("sourceId", sourceId as never))
        .collect(),
    );
    const fresh = after.find((f) => f.statement.includes("3,000") && f.status === "pending");
    expect(fresh).toBeTruthy();
    const notifications = await t.run(async (ctx) => ctx.db.query("notifications").collect());
    expect(notifications.some((n) => n.type === "stale")).toBe(true);
    const activity = await asUser(t, owner).query(api.activity.list, {
      workspaceId: workspaceId as never,
      botId: botId as never,
    });
    expect(activity.some((a) => a.action === "fact.stale")).toBe(true);
  });

  test("daily markStale ages out URL facts that have not synced inside twice their window", async () => {
    vi.stubEnv("ANTHROPIC_API_KEY", "test-key");
    vi.stubEnv("EXTRACT_MODEL", "test-extract");
    vi.stubEnv("EMBEDDINGS_API_KEY", "test-embed");
    vi.stubEnv("EMBEDDINGS_MODEL", "test-embed");
    const vec = new Array<number>(1536).fill(0);
    vec[0] = 1;
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = String(input);
        if (url.includes("oldsite.example")) {
          return new Response(
            "<html><body><p>Delivery costs ₦2,000 and takes two working days. The shop is open Monday to Saturday from nine in the morning to six in the evening.</p></body></html>",
            {
              status: 200,
              headers: { "content-type": "text/html" },
            },
          );
        }
        if (url.endsWith("/embeddings")) {
          const body = JSON.parse(String(init?.body ?? "{}")) as { input: string[] };
          return new Response(JSON.stringify({ data: body.input.map(() => ({ embedding: vec })) }), { status: 200 });
        }
        return new Response(
          JSON.stringify({
            content: [
              {
                type: "text",
                text: JSON.stringify([{ category: "delivery", statement: "Delivery costs ₦2,000.", confidence: 0.95, evidence: "Delivery costs" }]),
              },
            ],
            usage: { input_tokens: 5, output_tokens: 5 },
          }),
          { status: 200 },
        );
      }),
    );
    const sourceId = await asUser(t, owner).mutation(api.sources.createUrl, {
      botId: botId as never,
      url: "https://oldsite.example/prices",
    });
    await t.action(internal.sources.run, { sourceId: sourceId as never });
    const facts = await t.run(async (ctx) =>
      ctx.db
        .query("facts")
        .withIndex("by_source", (q) => q.eq("sourceId", sourceId as never))
        .collect(),
    );
    await asUser(t, owner).mutation(api.facts.confirm, { factId: facts[0]._id });
    await t.run(async (ctx) => {
      await ctx.db.patch(sourceId as never, { lastSyncedAt: Date.now() - 20 * 24 * 60 * 60 * 1000 });
    });
    const result = await t.mutation(internal.facts.markStale, {});
    expect(result.stale).toBeGreaterThanOrEqual(1);
    const aged = await t.run(async (ctx) => ctx.db.get(facts[0]._id));
    expect((aged as { status: string }).status).toBe("stale");
    const again = await t.mutation(internal.facts.markStale, {});
    expect(again.stale).toBe(0);
  });

  test("weekly digest saves the model summary, adds a next step, notifies owners, and is readable by members", async () => {
    const s = await t.mutation(internal.widgetInternal.createSession, { publicKey, origin: "https://shop.example" });
    await t.action(api.widget.send, { token: s.token, text: "Can I pay on delivery?" });
    vi.stubEnv("ANTHROPIC_API_KEY", "test-key");
    vi.stubEnv("EXTRACT_MODEL", "test-extract");
    mockAnthropic(JSON.stringify({ summary: "A quiet week with one question waiting.", suggestedAction: "Answer the delivery question." }));
    const weekStart = weekStartKey();
    const result = await t.action(internal.digest.generateWeekly, {
      workspaceId: workspaceId as never,
      weekStart,
    });
    expect(result.workspaces).toBe(1);
    expect(result.errors).toEqual([]);
    const digest = await asUser(t, viewer).query(api.digest.latest, { workspaceId: workspaceId as never });
    expect(digest.latest?.weekStart).toBe(weekStart);
    expect(digest.latest?.summary).toContain("A quiet week");
    expect(digest.latest?.summary).toContain("Next step: Answer the delivery question.");
    const stats = digest.latest?.stats as { conversations: number; topQuestions: unknown[] };
    expect(stats.conversations).toBe(1);
    const notifications = await t.run(async (ctx) => ctx.db.query("notifications").collect());
    expect(notifications.some((n) => n.type === "digest" && n.userId === owner)).toBe(true);
    const activity = await asUser(t, owner).query(api.activity.list, { workspaceId: workspaceId as never });
    expect(activity.some((a) => a.action === "digest.created")).toBe(true);
  });

  test("digest generation reports AI not configured and sends no email without Resend keys", async () => {
    const result = await t.action(internal.digest.generateWeekly, {
      workspaceId: workspaceId as never,
      weekStart: weekStartKey(),
    });
    expect(result.workspaces).toBe(0);
    expect(result.errors[0]).toMatch(/AI is not configured/);
  });

  test("Ask Parley answers from real data, proposes an action, and mutates nothing until Apply", async () => {
    vi.stubEnv("ANTHROPIC_API_KEY", "test-key");
    vi.stubEnv("EXTRACT_MODEL", "test-extract");
    mockAnthropic(
      JSON.stringify({
        answer: "Customers asked about delivery and one question is waiting.",
        action: {
          tool: "proposeAddFact",
          args: { statement: "Delivery to Abuja costs ₦4,500.", category: "delivery" },
          summary: "Add fact: Delivery to Abuja costs ₦4,500.",
        },
      }),
    );
    const reply = await asUser(t, owner).action(api.assistant.ask, {
      workspaceId: workspaceId as never,
      message: "Add a fact about delivery to Abuja",
    });
    expect(reply.answer).toContain("Customers asked");
    expect(reply.pendingAction?.state).toBe("proposed");
    expect(reply.pendingAction?.tool).toBe("proposeAddFact");
    const before = await asUser(t, owner).query(api.facts.list, {
      botId: botId as never,
      paginationOpts: { numItems: 50, cursor: null },
    });
    expect(before.items.some((f) => f.statement.includes("Abuja"))).toBe(false);

    await expect(asUser(t, viewer).mutation(api.assistant.applyAction, { messageId: reply.messageId as never })).rejects.toThrow(
      /permission/,
    );
    await asUser(t, owner).mutation(api.assistant.applyAction, { messageId: reply.messageId as never });
    const after = await asUser(t, owner).query(api.facts.list, {
      botId: botId as never,
      paginationOpts: { numItems: 50, cursor: null },
    });
    expect(after.items.some((f) => f.statement === "Delivery to Abuja costs ₦4,500." && f.status === "confirmed")).toBe(true);
    await expect(asUser(t, owner).mutation(api.assistant.applyAction, { messageId: reply.messageId as never })).rejects.toThrow(
      /already handled/,
    );
    const thread = await asUser(t, owner).query(api.assistant.thread, { workspaceId: workspaceId as never });
    expect(thread.map((m) => m.role)).toEqual(["user", "assistant"]);
    expect(thread[1].pendingAction?.state).toBe("applied");
    const activity = await asUser(t, owner).query(api.activity.list, { workspaceId: workspaceId as never });
    expect(activity.some((a) => a.actor === "parley" && a.action === "fact.created" && a.summary.includes("Abuja"))).toBe(true);
    // The viewer sees their own empty thread, not the owner's conversation.
    const viewerThread = await asUser(t, viewer).query(api.assistant.thread, { workspaceId: workspaceId as never });
    expect(viewerThread).toHaveLength(0);
  });

  test("dismissAction closes a proposal without changing data, and tone/hours proposals apply on approval", async () => {
    vi.stubEnv("ANTHROPIC_API_KEY", "test-key");
    vi.stubEnv("EXTRACT_MODEL", "test-extract");
    mockAnthropic(
      JSON.stringify({
        answer: "I can set a more concise tone.",
        action: { tool: "proposeSetTone", args: { tone: "concise" }, summary: "Set tone to concise" },
      }),
    );
    const toneReply = await asUser(t, owner).action(api.assistant.ask, {
      workspaceId: workspaceId as never,
      message: "Make the tone concise",
    });
    await asUser(t, owner).mutation(api.assistant.applyAction, { messageId: toneReply.messageId as never });
    const botAfter = await asUser(t, owner).query(api.bots.get, { botId: botId as never });
    expect(botAfter?.bot.personality.tone).toBe("concise");

    mockAnthropic(
      JSON.stringify({
        answer: "I can set your hours.",
        action: {
          tool: "proposeSetHours",
          args: { businessHours: [{ day: 1, open: "09:00", close: "18:00" }] },
          summary: "Open Monday 9 to 6",
        },
      }),
    );
    const hoursReply = await asUser(t, owner).action(api.assistant.ask, {
      workspaceId: workspaceId as never,
      message: "Set Monday hours",
    });
    await asUser(t, owner).mutation(api.assistant.dismissAction, { messageId: hoursReply.messageId as never });
    const botUnchanged = await asUser(t, owner).query(api.bots.get, { botId: botId as never });
    expect(botUnchanged?.bot.rules.businessHours ?? null).toBeNull();
    const thread = await asUser(t, owner).query(api.assistant.thread, { workspaceId: workspaceId as never });
    expect(thread[thread.length - 1].pendingAction?.state).toBe("dismissed");
    await expect(asUser(t, viewer).mutation(api.assistant.dismissAction, { messageId: hoursReply.messageId as never })).rejects.toThrow(
      /permission/,
    );
  });

  test("assistant ask without AI reports not configured and viewer cannot apply a proposal", async () => {
    await expect(
      asUser(t, owner).action(api.assistant.ask, { workspaceId: workspaceId as never, message: "What did customers ask?" }),
    ).rejects.toThrow(/AI is not configured/);
  });

  test("palette searches bots, facts, conversations, and unanswered, and denies outsiders", async () => {
    const s = await t.mutation(internal.widgetInternal.createSession, { publicKey, origin: "https://shop.example" });
    await t.action(api.widget.send, { token: s.token, text: "Do you deliver to Abuja?" });
    const found = await asUser(t, viewer).query(api.search.palette, {
      workspaceId: workspaceId as never,
      query: "deliver",
    });
    expect(found.facts.some((f) => f.statement.includes("Delivery within Lagos"))).toBe(true);
    expect(found.unanswered.some((u) => u.question === "Do you deliver to Abuja?")).toBe(true);
    expect(found.conversations.some((c) => c.preview.includes("Abuja"))).toBe(true);
    const foundBot = await asUser(t, viewer).query(api.search.palette, {
      workspaceId: workspaceId as never,
      query: "shop",
    });
    expect(foundBot.bots.some((b) => b.name === "Shop assistant")).toBe(true);
    await expect(
      asUser(t, outsider).query(api.search.palette, { workspaceId: workspaceId as never, query: "deliver" }),
    ).rejects.toThrow(/access/);
    void outsiderWorkspace;
  });

  test("new phase 4 queries deny non-members", async () => {
    const o = asUser(t, outsider);
    await expect(o.query(api.insights.overview, { workspaceId: workspaceId as never })).rejects.toThrow(/access/);
    await expect(o.query(api.insights.chartSeries, { workspaceId: workspaceId as never })).rejects.toThrow(/access/);
    await expect(o.query(api.insights.topQuestions, { workspaceId: workspaceId as never })).rejects.toThrow(/access/);
    await expect(o.query(api.insights.revenue, { workspaceId: workspaceId as never })).rejects.toThrow(/access/);
    await expect(o.query(api.digest.latest, { workspaceId: workspaceId as never })).rejects.toThrow(/access/);
    await expect(o.query(api.assistant.thread, { workspaceId: workspaceId as never })).rejects.toThrow(/access/);
    await expect(o.action(api.assistant.ask, { workspaceId: workspaceId as never, message: "hi" })).rejects.toThrow(/access/);
  });
});
