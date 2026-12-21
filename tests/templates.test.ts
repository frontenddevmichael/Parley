import { beforeEach, describe, expect, test } from "vitest";
import { api, internal } from "../convex/_generated/api";
import { addMember, asUser, createUser, createWorkspaceFor, setup } from "./helpers";

describe("T7.4 template gallery", () => {
  let t: ReturnType<typeof setup>;
  let owner: string;
  let viewer: string;
  let outsider: string;
  let workspaceId: string;

  beforeEach(async () => {
    t = setup();
    await t.mutation(internal.seed.seed, {});
    owner = await createUser(t, "amaka@example.com");
    viewer = await createUser(t, "chi@example.com");
    outsider = await createUser(t, "nope@example.com");
    workspaceId = await createWorkspaceFor(t, owner, "Maison Ola");
    await addMember(t, workspaceId, viewer, "viewer");
  });

  test("list returns the six seeded templates and enforces workspace membership", async () => {
    const templates = await asUser(t, viewer).query(api.templates.list, { workspaceId: workspaceId as never });
    expect(templates.map((row) => row.key).sort()).toEqual(["beauty", "fashion", "food", "other", "retail", "services"]);
    expect(templates.every((row) => row.starterQuestions.length > 0)).toBe(true);
    await expect(
      asUser(t, outsider).query(api.templates.list, { workspaceId: workspaceId as never }),
    ).rejects.toThrow();
  });

  test("apply denies viewers and outsiders, rejects unknown keys, and creates a draft bot from a template", async () => {
    await expect(
      asUser(t, viewer).mutation(api.templates.apply, { workspaceId: workspaceId as never, templateKey: "food" }),
    ).rejects.toThrow();
    await expect(
      asUser(t, outsider).mutation(api.templates.apply, { workspaceId: workspaceId as never, templateKey: "food" }),
    ).rejects.toThrow();
    await expect(
      asUser(t, owner).mutation(api.templates.apply, { workspaceId: workspaceId as never, templateKey: "missing" }),
    ).rejects.toThrow(/unknown template/i);

    await t.run(async (ctx) => {
      const template = await ctx.db
        .query("templates")
        .withIndex("by_key", (q) => q.eq("key", "food"))
        .unique();
      await ctx.db.patch(template!._id, {
        defaultRules: { avoidTopics: ["crypto"], escalateOn: ["complain"], afterHoursMessage: "We are closed." },
      });
    });

    const result = await asUser(t, owner).mutation(api.templates.apply, {
      workspaceId: workspaceId as never,
      templateKey: "food",
      name: "  Maison Kitchen  ",
    });
    expect(result.templateKey).toBe("food");
    const bot = await asUser(t, owner).query(api.bots.get, { botId: result.botId as never });
    expect(bot?.bot).toMatchObject({
      name: "Maison Kitchen",
      status: "draft",
      templateKey: "food",
      proactivity: "answer",
      rules: {
        avoidTopics: ["crypto"],
        escalateOn: ["complain"],
        afterHoursMessage: "We are closed.",
      },
    });
    expect(bot?.bot.publicKey).toMatch(/^pk_[0-9a-f]{32}$/);
    expect(bot?.bot.widget.allowedDomains).toEqual([]);

    const activity = await t.run(async (ctx) => ctx.db.query("activity").collect());
    expect(activity.some((row) => row.action === "bot.created" && row.targetId === result.botId)).toBe(true);

    // Starter questions from the template feed the interview's first question.
    const thread = await asUser(t, owner).query(api.interview.thread, { botId: result.botId as never });
    expect(thread.starters.map((s) => s.question)).toContain("What are your opening hours?");
    expect(thread.firstQuestion?.question).toBe("Which areas do you deliver to, and what is the fee?");
  });

  test("apply honors the plan bot limit", async () => {
    const first = await asUser(t, owner).mutation(api.templates.apply, {
      workspaceId: workspaceId as never,
      templateKey: "fashion",
    });
    expect(first.botId).toBeTruthy();
    await expect(
      asUser(t, owner).mutation(api.templates.apply, {
        workspaceId: workspaceId as never,
        templateKey: "retail",
      }),
    ).rejects.toThrow(/bot limit|Upgrade/i);
  });
});
