import { afterEach, describe, expect, test, vi } from "vitest";
import { api, internal } from "../convex/_generated/api";
import type { Id } from "../convex/_generated/dataModel";
import { periodKey } from "../convex/lib/format";
import { limitFor, limitMessage } from "../convex/lib/limits";
import { parsePaystackSubscriptionEvent } from "../convex/lib/paystack";
import { addMember, asUser, createUser, createWorkspaceFor, setup } from "./helpers";

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

async function seedPlans(t: ReturnType<typeof setup>) {
  await t.mutation(internal.seed.seed, {});
}

async function setPlanCode(t: ReturnType<typeof setup>, key: string, code: string) {
  await t.run(async (ctx) => {
    const plan = await ctx.db
      .query("plans")
      .withIndex("by_key", (q) => q.eq("key", key))
      .unique();
    if (!plan) throw new Error(`Missing plan ${key}`);
    await ctx.db.patch(plan._id, { paystackPlanCode: code });
  });
}

function mockJsonFetch(body: unknown, status = 200) {
  const fn = vi.fn(async () =>
    new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } }),
  );
  vi.stubGlobal("fetch", fn);
  return fn;
}

describe("phase 6: billing backend", () => {
  test("billing.current and billing.usage expose plan, subscription, limits and live counts; non-members are denied", async () => {
    const t = setup();
    await seedPlans(t);
    vi.stubEnv("PAYSTACK_SECRET_KEY", "");
    const owner = await createUser(t, "amaka@example.com");
    const workspaceId = await createWorkspaceFor(t, owner, "Maison Ola");

    const current = await asUser(t, owner).query(api.billing.current, {
      workspaceId: workspaceId as never,
    });
    expect(current.role).toBe("owner");
    expect(current.billingConfigured).toBe(false);
    expect(current.plan).toMatchObject({ key: "free", name: "Free", priceKobo: 0 });
    expect(current.plan?.limits).toMatchObject({ conversations: 50, bots: 1 });
    expect(current.subscription).toMatchObject({ planKey: "free", status: "free" });
    expect(current.plans.map((plan) => plan.key)).toEqual(["free", "starter", "growth"]);
    expect(current.plans.find((plan) => plan.key === "starter")?.checkoutReady).toBe(false);

    const usage = await asUser(t, owner).query(api.billing.usage, {
      workspaceId: workspaceId as never,
    });
    expect(usage).toMatchObject({
      conversations: 0,
      pagesCrawled: 0,
      bots: 0,
      members: 1,
      planKey: "free",
      planName: "Free",
    });
    expect(usage.limits).toMatchObject({ conversations: 50, pages: 25 });

    const outsider = await createUser(t, "tunde@example.com");
    await expect(
      asUser(t, outsider).query(api.billing.current, { workspaceId: workspaceId as never }),
    ).rejects.toThrow(/do not have access/);
    await expect(
      asUser(t, outsider).query(api.billing.usage, { workspaceId: workspaceId as never }),
    ).rejects.toThrow(/do not have access/);
    await expect(
      t.query(api.billing.current, { workspaceId: workspaceId as never }),
    ).rejects.toThrow(/Sign in/);
  });

  test("startCheckout requires admin or owner, a configured paid plan, and platform keys", async () => {
    const t = setup();
    await seedPlans(t);
    await setPlanCode(t, "starter", "PLN_starter");
    vi.stubEnv("PAYSTACK_SECRET_KEY", "");
    vi.stubEnv("SITE_URL", "https://app.parley.test");
    const owner = await createUser(t, "amaka@example.com");
    const workspaceId = await createWorkspaceFor(t, owner, "Maison Ola");
    const viewer = await createUser(t, "viewer@example.com");
    const editor = await createUser(t, "editor@example.com");
    await addMember(t, workspaceId, viewer, "viewer");
    await addMember(t, workspaceId, editor, "editor");

    await expect(
      t.action(api.billing.startCheckout, { workspaceId: workspaceId as never, planKey: "starter" }),
    ).rejects.toThrow(/Sign in/);
    await expect(
      asUser(t, viewer).action(api.billing.startCheckout, {
        workspaceId: workspaceId as never,
        planKey: "starter",
      }),
    ).rejects.toThrow(/permission/);
    await expect(
      asUser(t, editor).action(api.billing.startCheckout, {
        workspaceId: workspaceId as never,
        planKey: "starter",
      }),
    ).rejects.toThrow(/permission/);
    await expect(
      asUser(t, owner).action(api.billing.startCheckout, {
        workspaceId: workspaceId as never,
        planKey: "free",
      }),
    ).rejects.toThrow(/Choose a paid plan/);
    await expect(
      asUser(t, owner).action(api.billing.startCheckout, {
        workspaceId: workspaceId as never,
        planKey: "growth",
      }),
    ).rejects.toThrow(/not ready for checkout/);
    await expect(
      asUser(t, owner).action(api.billing.startCheckout, {
        workspaceId: workspaceId as never,
        planKey: "starter",
      }),
    ).rejects.toThrow(/Billing is not configured/);

    vi.stubEnv("PAYSTACK_SECRET_KEY", "sk_test_platform_key");
    const fetchMock = mockJsonFetch({
      status: true,
      data: {
        authorization_url: "https://checkout.paystack.com/abc123",
        access_code: "abc123",
        reference: "parley_sub_ref",
      },
    });
    const result = await asUser(t, owner).action(api.billing.startCheckout, {
      workspaceId: workspaceId as never,
      planKey: "starter",
    });
    expect(result.authorizationUrl).toBe("https://checkout.paystack.com/abc123");
    expect(result.reference).toBe("parley_sub_ref");
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("https://api.paystack.co/transaction/initialize");
    expect((init.headers as Record<string, string>).authorization).toBe(
      "Bearer sk_test_platform_key",
    );
    const body = JSON.parse(String(init.body)) as {
      email: string;
      amount: number;
      plan: string;
      callback_url: string;
      metadata: { workspaceId: string; planKey: string };
    };
    expect(body).toMatchObject({
      email: "amaka@example.com",
      amount: 1_500_000,
      plan: "PLN_starter",
      callback_url: "https://app.parley.test/app/billing",
      metadata: { workspaceId, planKey: "starter" },
    });

    const current = await asUser(t, owner).query(api.billing.current, {
      workspaceId: workspaceId as never,
    });
    expect(current.billingConfigured).toBe(true);
    expect(current.plans.find((plan) => plan.key === "starter")?.checkoutReady).toBe(true);
  });

  test("subscription webhook activates plans, tracks status changes, and downgrades on cancel", async () => {
    const t = setup();
    await seedPlans(t);
    await setPlanCode(t, "starter", "PLN_starter");
    await setPlanCode(t, "growth", "PLN_growth");
    const owner = await createUser(t, "amaka@example.com");
    const workspaceId = await createWorkspaceFor(t, owner, "Maison Ola");
    const wsId = workspaceId as Id<"workspaces">;
    const renewsAt = Date.now() + 30 * 24 * 60 * 60 * 1000;

    const activated = await t.mutation(internal.billingInternal.applyWebhook, {
      event: "charge.success",
      workspaceId,
      planKey: "starter",
      planCode: "PLN_starter",
      subscriptionCode: "SUB_1",
      customerCode: "CUS_1",
      renewsAt,
    });
    expect(activated).toEqual({ updated: true, planKey: "starter", status: "active" });
    let state = await t.run(async (ctx) => ({
      workspace: await ctx.db.get(wsId),
      subscription: await ctx.db.query("subscriptions").first(),
      activity: await ctx.db.query("activity").collect(),
    }));
    expect(state.workspace?.plan).toBe("starter");
    expect(state.subscription).toMatchObject({
      workspaceId,
      planKey: "starter",
      status: "active",
      paystackSubscriptionCode: "SUB_1",
      paystackCustomerCode: "CUS_1",
      renewsAt,
    });
    expect(state.activity.some((a) => a.action === "billing.plan_changed")).toBe(true);
    const starterLimit = await t.query(internal.usage.check, {
      workspaceId: workspaceId as never,
      metric: "conversations",
    });
    expect(starterLimit.limit).toBe(500);

    const repeat = await t.mutation(internal.billingInternal.applyWebhook, {
      event: "charge.success",
      workspaceId,
      planKey: "starter",
      planCode: "PLN_starter",
      subscriptionCode: "SUB_1",
      customerCode: "CUS_1",
      renewsAt,
    });
    expect(repeat.updated).toBe(false);
    const activityAfterRepeat = await t.run(async (ctx) => ctx.db.query("activity").collect());
    expect(activityAfterRepeat.filter((a) => a.action === "billing.plan_changed")).toHaveLength(1);

    const failed = await t.mutation(internal.billingInternal.applyWebhook, {
      event: "invoice.payment_failed",
      subscriptionCode: "SUB_1",
    });
    expect(failed).toEqual({ updated: true, planKey: "starter", status: "past_due" });
    state = await t.run(async (ctx) => ({
      workspace: await ctx.db.get(wsId),
      subscription: await ctx.db.query("subscriptions").first(),
      activity: await ctx.db.query("activity").collect(),
    }));
    expect(state.workspace?.plan).toBe("starter");
    expect(state.subscription?.status).toBe("past_due");
    expect(state.activity.some((a) => a.action === "billing.payment_failed")).toBe(true);
    const failedAgain = await t.mutation(internal.billingInternal.applyWebhook, {
      event: "invoice.payment_failed",
      subscriptionCode: "SUB_1",
    });
    expect(failedAgain.updated).toBe(false);

    const nextRenew = renewsAt + 30 * 24 * 60 * 60 * 1000;
    const created = await t.mutation(internal.billingInternal.applyWebhook, {
      event: "subscription.create",
      subscriptionCode: "SUB_1",
      customerCode: "CUS_1",
      renewsAt: nextRenew,
    });
    expect(created).toEqual({ updated: true, planKey: "starter", status: "active" });
    const activeSub = await t.run(async (ctx) => ctx.db.query("subscriptions").first());
    expect(activeSub?.status).toBe("active");
    expect(activeSub?.renewsAt).toBe(nextRenew);

    const disabled = await t.mutation(internal.billingInternal.applyWebhook, {
      event: "subscription.disable",
      subscriptionCode: "SUB_1",
    });
    expect(disabled).toEqual({ updated: true, planKey: "starter", status: "cancelled" });
    state = await t.run(async (ctx) => ({
      workspace: await ctx.db.get(wsId),
      subscription: await ctx.db.query("subscriptions").first(),
      activity: await ctx.db.query("activity").collect(),
    }));
    expect(state.workspace?.plan).toBe("free");
    expect(state.subscription?.status).toBe("cancelled");
    const freeLimit = await t.query(internal.usage.check, {
      workspaceId: workspaceId as never,
      metric: "conversations",
    });
    expect(freeLimit.limit).toBe(50);
    const disabledAgain = await t.mutation(internal.billingInternal.applyWebhook, {
      event: "subscription.disable",
      subscriptionCode: "SUB_1",
    });
    expect(disabledAgain.updated).toBe(false);

    const upgraded = await t.mutation(internal.billingInternal.applyWebhook, {
      event: "charge.success",
      workspaceId,
      planCode: "PLN_growth",
      subscriptionCode: "SUB_2",
    });
    expect(upgraded).toEqual({ updated: true, planKey: "growth", status: "active" });
    const growthLimit = await t.query(internal.usage.check, {
      workspaceId: workspaceId as never,
      metric: "conversations",
    });
    expect(growthLimit.limit).toBe(3000);
    const finalSub = await t.run(async (ctx) => ctx.db.query("subscriptions").first());
    expect(finalSub?.paystackSubscriptionCode).toBe("SUB_2");
  });

  test("parsePaystackSubscriptionEvent normalizes platform subscription events and ignores others", () => {
    const parsed = parsePaystackSubscriptionEvent({
      event: "charge.success",
      data: {
        reference: "ref_1",
        metadata: { workspaceId: "ws_1", planKey: "starter" },
        plan: { plan_code: "PLN_starter" },
        subscription_code: "SUB_1",
        customer: { customer_code: "CUS_1" },
        next_payment_date: "2027-01-19T10:00:00.000Z",
      },
    });
    expect(parsed).toEqual({
      event: "charge.success",
      workspaceId: "ws_1",
      planKey: "starter",
      planCode: "PLN_starter",
      subscriptionCode: "SUB_1",
      customerCode: "CUS_1",
      renewsAt: Date.parse("2027-01-19T10:00:00.000Z"),
    });

    const disabled = parsePaystackSubscriptionEvent({
      event: "subscription.disable",
      data: { subscription_code: "SUB_1", status: "disabled" },
    });
    expect(disabled).toMatchObject({
      event: "subscription.disable",
      subscriptionCode: "SUB_1",
      workspaceId: null,
      planCode: null,
    });

    expect(parsePaystackSubscriptionEvent({ event: "transfer.success", data: {} })).toBeNull();
    expect(
      parsePaystackSubscriptionEvent({
        event: "charge.success",
        data: { metadata: { botId: "bot_1" }, reference: "ref_1" },
      }),
    ).toBeNull();
    expect(parsePaystackSubscriptionEvent(null)).toBeNull();
  });
});

describe("phase 6: usage meters and plan limits", () => {
  test("bot creation refuses at the free limit and works after an upgrade, then downgrade lowers the limit at once", async () => {
    const t = setup();
    await seedPlans(t);
    const owner = await createUser(t, "amaka@example.com");
    const workspaceId = await createWorkspaceFor(t, owner, "Maison Ola");
    const wsId = workspaceId as Id<"workspaces">;

    const first = await asUser(t, owner).mutation(api.bots.create, {
      workspaceId: wsId,
      name: "First bot",
    });
    expect(first).toBeTruthy();
    const atFreeCap = await t.query(internal.usage.check, {
      workspaceId: wsId,
      metric: "bots",
    });
    expect(atFreeCap).toMatchObject({ allowed: false, used: 1, limit: 1 });
    expect(atFreeCap.message).toMatch(/plan includes 1 bot/);
    expect(atFreeCap.message).toMatch(/Upgrade in Billing/);
    await expect(
      asUser(t, owner).mutation(api.bots.create, { workspaceId: wsId, name: "Second bot" }),
    ).rejects.toThrow(/plan includes 1 bot/);

    await t.run(async (ctx) => {
      await ctx.db.patch(wsId, { plan: "starter" });
    });
    const afterUpgrade = await t.query(internal.usage.check, {
      workspaceId: wsId,
      metric: "bots",
    });
    expect(afterUpgrade).toMatchObject({ allowed: true, used: 1, limit: 2, message: null });
    const second = await asUser(t, owner).mutation(api.bots.create, {
      workspaceId: wsId,
      name: "Second bot",
    });
    expect(second).toBeTruthy();
    const atStarterCap = await t.query(internal.usage.check, {
      workspaceId: wsId,
      metric: "bots",
    });
    expect(atStarterCap).toMatchObject({ allowed: false, used: 2, limit: 2 });

    await t.run(async (ctx) => {
      await ctx.db.patch(wsId, { plan: "free" });
    });
    const afterDowngrade = await t.query(internal.usage.check, {
      workspaceId: wsId,
      metric: "bots",
    });
    expect(afterDowngrade).toMatchObject({ allowed: false, used: 2, limit: 1 });
    await expect(
      asUser(t, owner).mutation(api.bots.create, { workspaceId: wsId, name: "Third bot" }),
    ).rejects.toThrow(/plan includes 1 bot/);
  });

  test("page crawling stops at the plan page limit and counts each crawled page", async () => {
    const t = setup();
    await seedPlans(t);
    vi.stubEnv("ANTHROPIC_API_KEY", "");
    vi.stubEnv("OPENROUTER_API_KEY", "");
    vi.stubEnv("EXTRACT_MODEL", "");
    const owner = await createUser(t, "amaka@example.com");
    const workspaceId = await createWorkspaceFor(t, owner, "Maison Ola");
    const wsId = workspaceId as Id<"workspaces">;
    const botId = await asUser(t, owner).mutation(api.bots.create, {
      workspaceId: wsId,
      name: "Shop assistant",
    });

    const setPages = async (n: number) => {
      await t.run(async (ctx) => {
        const workspace = await ctx.db.get(wsId);
        const period = periodKey(Date.now(), workspace?.timezone ?? "Africa/Lagos");
        const existing = await ctx.db
          .query("usage")
          .withIndex("by_workspace_period", (q) => q.eq("workspaceId", wsId).eq("period", period))
          .unique();
        if (existing) await ctx.db.patch(existing._id, { pagesCrawled: n });
        else {
          await ctx.db.insert("usage", {
            workspaceId: wsId,
            period,
            conversations: 0,
            pagesCrawled: n,
            tokensIn: 0,
            tokensOut: 0,
          });
        }
      });
    };

    await setPages(25);
    await expect(
      asUser(t, owner).mutation(api.sources.createUrl, {
        botId: botId as never,
        url: "https://shop.example/prices",
      }),
    ).rejects.toThrow(/crawled pages/);

    await setPages(24);
    const sourceId = await asUser(t, owner).mutation(api.sources.createUrl, {
      botId: botId as never,
      url: "https://shop.example/prices",
    });
    await setPages(25);
    const blockedFetch = vi.fn();
    vi.stubGlobal("fetch", blockedFetch);
    await expect(
      t.action(internal.ingest.extract.extractSource, { sourceId }),
    ).rejects.toThrow(/crawled pages/);
    expect(blockedFetch).not.toHaveBeenCalled();

    await setPages(24);
    const html = `<html><body><p>${`Delivery within Lagos costs ₦2,500 and takes two working days. `.repeat(4)}</p></body></html>`;
    const okFetch = vi.fn(
      async () => new Response(html, { status: 200, headers: { "content-type": "text/html" } }),
    );
    vi.stubGlobal("fetch", okFetch);
    await expect(
      t.action(internal.ingest.extract.extractSource, { sourceId }),
    ).rejects.toThrow(/AI is not configured/i);
    expect(okFetch).toHaveBeenCalledTimes(1);
    const after = await t.query(internal.usage.check, {
      workspaceId: wsId,
      metric: "pagesCrawled",
    });
    expect(after).toMatchObject({ allowed: false, used: 25, limit: 25 });
  });

  test("member limit check refuses invites over the cap and tracks live counts", async () => {
    const t = setup();
    await seedPlans(t);
    const owner = await createUser(t, "amaka@example.com");
    const workspaceId = await createWorkspaceFor(t, owner, "Maison Ola");
    const wsId = workspaceId as Id<"workspaces">;

    const before = await asUser(t, owner).query(api.usage.forWorkspace, { workspaceId: wsId });
    expect(before).toMatchObject({ bots: 0, members: 1 });
    expect(before.limits).toMatchObject({ bots: 1, members: 2 });
    const allowed = await t.query(internal.usage.check, {
      workspaceId: wsId,
      metric: "members",
    });
    expect(allowed).toMatchObject({ allowed: true, used: 1, limit: 2, message: null });

    const second = await createUser(t, "tunde@example.com");
    await addMember(t, workspaceId, second, "editor");
    const capped = await t.query(internal.usage.check, {
      workspaceId: wsId,
      metric: "members",
    });
    expect(capped).toMatchObject({ allowed: false, used: 2, limit: 2 });
    expect(capped.message).toMatch(/plan includes 2 team members/);

    await t.run(async (ctx) => {
      await ctx.db.patch(wsId, { plan: "growth" });
    });
    const upgraded = await t.query(internal.usage.check, {
      workspaceId: wsId,
      metric: "members",
    });
    expect(upgraded).toMatchObject({ allowed: true, used: 2, limit: 10, message: null });
  });

  test("limit helpers fall back to free defaults and build clear messages", () => {
    expect(limitFor(null, "conversations")).toBe(50);
    expect(limitFor(null, "pagesCrawled")).toBe(25);
    expect(limitFor(null, "bots")).toBe(1);
    expect(limitFor(null, "members")).toBe(2);
    expect(limitFor({ limits: { conversations: 500, pages: 100, bots: 2, members: 4 } }, "bots")).toBe(2);
    expect(limitMessage("conversations", 50)).toMatch(/50 conversations/);
    expect(limitMessage("pagesCrawled", 25)).toMatch(/25 crawled pages/);
    expect(limitMessage("bots", 1)).toMatch(/1 bot\./);
    expect(limitMessage("members", 2)).toMatch(/2 team members/);
  });
});
