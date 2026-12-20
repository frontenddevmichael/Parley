import { beforeEach, describe, expect, test } from "vitest";
import { api, internal } from "../convex/_generated/api";
import { parseExtraction, chunkText } from "../convex/ingest/extract";
import { addMember, asUser, createUser, createWorkspaceFor, setup } from "./helpers";

describe("extraction parsing", () => {
  test("parses a JSON array inside a code fence", () => {
    const raw = '```json\n[{"category":"pricing","statement":"Delivery within Lagos costs ₦2,500","confidence":0.95,"evidence":"Lagos delivery is ₦2,500"}]\n```';
    const facts = parseExtraction(raw);
    expect(facts).toHaveLength(1);
    expect(facts[0].category).toBe("pricing");
    expect(facts[0].confidence).toBe(0.95);
  });

  test("rejects invalid JSON and drops unknown categories", () => {
    expect(() => parseExtraction("not json")).toThrow(/valid JSON/);
    const facts = parseExtraction(
      JSON.stringify([
        { category: "made-up", statement: "x", confidence: 0.5, evidence: "" },
        { category: "hours", statement: "Open Monday to Saturday, 9am to 6pm", confidence: 2, evidence: "Mon-Sat" },
      ]),
    );
    expect(facts).toHaveLength(1);
    expect(facts[0].confidence).toBe(1);
  });

  test("chunks long text with overlap", () => {
    const chunks = chunkText("a".repeat(13000));
    expect(chunks.length).toBeGreaterThan(1);
    expect(chunks[0].length).toBe(6000);
  });
});

describe("bots, sources, facts, conflicts, activity", () => {
  let t: ReturnType<typeof setup>;
  let owner: string;
  let outsider: string;
  let workspaceId: string;
  let botId: string;

  beforeEach(async () => {
    t = setup();
    await t.mutation(internal.seed.seed, {});
    owner = await createUser(t, "amaka@example.com");
    outsider = await createUser(t, "bob@example.com");
    workspaceId = await createWorkspaceFor(t, owner, "Maison Ola");
    botId = await asUser(t, owner).mutation(api.bots.create, {
      workspaceId: workspaceId as never,
      name: "Maison Ola Assistant",
      templateKey: "fashion",
    });
  });

  test("creates a bot with a unique publicKey and draft status", async () => {
    const bot = await t.run(async (ctx) => ctx.db.get(botId as never));
    expect(bot).toMatchObject({ name: "Maison Ola Assistant", status: "draft" });
    expect((bot as { publicKey: string }).publicKey).toMatch(/^pk_[0-9a-f]{32}$/);
    // The free plan allows one bot; upgrade the test workspace before adding a second.
    await t.run(async (ctx) => {
      await ctx.db.patch(workspaceId as never, { plan: "starter" });
    });
    const second = await asUser(t, owner).mutation(api.bots.create, {
      workspaceId: workspaceId as never,
      name: "Second bot",
    });
    const bot2 = await t.run(async (ctx) => ctx.db.get(second as never));
    expect((bot2 as { publicKey: string }).publicKey).not.toBe((bot as { publicKey: string }).publicKey);
  });

  test("bot list is scoped to workspace members", async () => {
    await expect(
      asUser(t, outsider).query(api.bots.list, { workspaceId: workspaceId as never }),
    ).rejects.toThrow(/access/);
    const list = await asUser(t, owner).query(api.bots.list, { workspaceId: workspaceId as never });
    expect(list).toHaveLength(1);
    expect(list[0].name).toBe("Maison Ola Assistant");
  });

  test("applyTemplate stores the template key", async () => {
    const result = await asUser(t, owner).mutation(api.bots.applyTemplate, {
      botId: botId as never,
      templateKey: "food",
    });
    expect(result.starterQuestions.length).toBeGreaterThan(0);
    const got = await asUser(t, owner).query(api.bots.get, { botId: botId as never });
    expect(got?.bot.templateKey).toBe("food");
  });

  test("viewer cannot create sources, editor can", async () => {
    await addMember(t, workspaceId, outsider, "viewer");
    await expect(
      asUser(t, outsider).mutation(api.sources.createText, {
        botId: botId as never,
        title: "Price list",
        text: "Delivery within Lagos costs ₦2,500 and takes 2 working days for every order.",
      }),
    ).rejects.toThrow(/permission/);
    const sourceId = await asUser(t, owner).mutation(api.sources.createText, {
      botId: botId as never,
      title: "Price list",
      text: "Delivery within Lagos costs ₦2,500 and takes 2 working days for every order.",
    });
    const source = await asUser(t, owner).query(api.sources.get, { sourceId });
    expect(source?.source.title).toBe("Price list");
    expect(source?.source.status).not.toBe("undefined");
  });

  test("source state machine transitions queued to failed with a readable error when AI is not configured", async () => {
    delete process.env.ANTHROPIC_API_KEY;
    delete process.env.EXTRACT_MODEL;
    const sourceId = await asUser(t, owner).mutation(api.sources.createText, {
      botId: botId as never,
      title: "Policies",
      text: "Returns are accepted within 7 days with a receipt. Delivery in Lagos is ₦2,500.",
    });
    await t.action(internal.sources.run, { sourceId: sourceId as never });
    const source = await t.run(async (ctx) => ctx.db.get(sourceId as never));
    expect((source as { status: string }).status).toBe("failed");
    expect((source as { error: string }).error).toMatch(/AI is not configured/);
  });

  test("confirm, reject, restore, and supersede chain work and log activity", async () => {
    const factId = await t.run(async (ctx) =>
      ctx.db.insert("facts", {
        botId: botId as never,
        workspaceId: workspaceId as never,
        category: "delivery" as const,
        statement: "Delivery within Lagos costs ₦2,000",
        origin: "manual" as const,
        status: "pending" as const,
      }),
    );
    const queue = await asUser(t, owner).query(api.facts.reviewQueue, { botId: botId as never });
    expect(queue).toHaveLength(1);

    await asUser(t, owner).mutation(api.facts.confirm, { factId: factId as never });
    let fact = await t.run(async (ctx) => ctx.db.get(factId as never));
    expect((fact as { status: string }).status).toBe("confirmed");

    await asUser(t, owner).mutation(api.facts.restore, { factId: factId as never, status: "pending" });
    await asUser(t, owner).mutation(api.facts.reject, { factId: factId as never });
    fact = await t.run(async (ctx) => ctx.db.get(factId as never));
    expect((fact as { status: string }).status).toBe("rejected");

    const editedId = await asUser(t, owner).mutation(api.facts.edit, {
      factId: factId as never,
      statement: "Delivery within Lagos costs ₦2,500",
      category: "delivery",
    });
    const edited = await t.run(async (ctx) => ctx.db.get(editedId as never));
    const old = await t.run(async (ctx) => ctx.db.get(factId as never));
    expect((edited as { supersedes: string }).supersedes).toBe(factId);
    expect((edited as { status: string }).status).toBe("confirmed");
    expect((old as { status: string }).status).toBe("rejected");

    const list = await asUser(t, owner).query(api.facts.list, {
      botId: botId as never,
      status: "confirmed",
      paginationOpts: { numItems: 20, cursor: null },
    });
    expect(list.items.some((f) => f._id === editedId)).toBe(true);

    const activity = await asUser(t, owner).query(api.activity.list, {
      workspaceId: workspaceId as never,
      botId: botId as never,
    });
    expect(activity.some((a) => a.action === "fact.edited" && a.hasRollback)).toBe(true);
  });

  test("rollback restores the fact superseded by an edit", async () => {
    const factId = await asUser(t, owner).mutation(api.facts.createManual, {
      botId: botId as never,
      statement: "Delivery costs ₦2,000",
      category: "delivery",
    });
    const editedId = await asUser(t, owner).mutation(api.facts.edit, {
      factId,
      statement: "Delivery costs ₦3,000",
    });
    const activity = await asUser(t, owner).query(api.activity.list, {
      workspaceId: workspaceId as never,
      botId: botId as never,
    });
    const entry = activity.find((a) => a.action === "fact.edited");
    expect(entry).toBeTruthy();
    await asUser(t, owner).mutation(api.activity.rollback, { activityId: entry!._id });

    const original = await t.run(async (ctx) => ctx.db.get(factId as never));
    expect((original as { status: string }).status).toBe("confirmed");
    const newer = await t.run(async (ctx) => ctx.db.get(editedId as never));
    expect((newer as { status: string }).status).toBe("rejected");
  });

  test("contradicting facts create a resolvable conflict", async () => {
    const factA = await asUser(t, owner).mutation(api.facts.createManual, {
      botId: botId as never,
      statement: "Delivery within Lagos costs ₦2,000",
      category: "delivery",
    });
    const factB = await t.run(async (ctx) =>
      ctx.db.insert("facts", {
        botId: botId as never,
        workspaceId: workspaceId as never,
        category: "delivery" as const,
        statement: "Delivery within Lagos costs ₦3,000",
        origin: "crawl" as const,
        status: "pending" as const,
      }),
    );
    const conflictId = await t.run(async (ctx) =>
      ctx.runMutation(internal.conflicts.createDetect, {
        botId: botId as never,
        factAId: factA as never,
        factBId: factB as never,
      }),
    );
    const open = await asUser(t, owner).query(api.conflicts.listOpen, { botId: botId as never });
    expect(open).toHaveLength(1);
    expect(open[0].factA.statement).toContain("₦2,000");

    await asUser(t, owner).mutation(api.conflicts.resolve, {
      conflictId: conflictId as never,
      choice: "b",
      statement: "Delivery within Lagos costs ₦3,500",
      category: "delivery",
    });
    const after = await asUser(t, owner).query(api.conflicts.listOpen, { botId: botId as never });
    expect(after).toHaveLength(0);
    const confirmed = await asUser(t, owner).query(api.facts.list, {
      botId: botId as never,
      status: "confirmed",
      paginationOpts: { numItems: 20, cursor: null },
    });
    expect(confirmed.items.some((f) => f.statement.includes("₦3,500"))).toBe(true);
  });

  test("cross-workspace facts access is denied", async () => {
    const factId = await asUser(t, owner).mutation(api.facts.createManual, {
      botId: botId as never,
      statement: "Open Monday to Friday, 9am to 6pm",
      category: "hours",
    });
    await expect(asUser(t, outsider).query(api.facts.get, { factId })).rejects.toThrow(/access/);
    await expect(
      asUser(t, outsider).mutation(api.facts.confirm, { factId }),
    ).rejects.toThrow(/access/);
  });
});
