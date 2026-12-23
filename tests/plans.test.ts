import { describe, expect, test } from "vitest";
import { api, internal } from "../convex/_generated/api";
import { setup } from "./helpers";

describe("pricing page plans query", () => {
  test("listPublic returns the seeded plans in price order without auth", async () => {
    const t = setup();
    await t.mutation(internal.seed.seed, {});

    const plans = await t.query(api.plans.listPublic, {});

    expect(plans.map((plan) => plan.key)).toEqual(["free", "starter", "growth"]);
    expect(plans[0]).toMatchObject({ name: "Free", priceKobo: 0 });
    expect(plans[1]).toMatchObject({ name: "Starter", priceKobo: 1_500_000 });
    expect(plans[2]).toMatchObject({ name: "Growth", priceKobo: 4_500_000 });
    expect(plans[2].limits).toMatchObject({ conversations: 3000, pages: 500, bots: 5, members: 10, whiteLabel: true });
    expect(plans[0].limits.whiteLabel).toBe(false);
    // Only public fields are returned (no Paystack plan code).
    expect(Object.keys(plans[0]).sort()).toEqual(["key", "limits", "name", "priceKobo"]);
  });

  test("listPublic is empty before seeding", async () => {
    const t = setup();
    expect(await t.query(api.plans.listPublic, {})).toEqual([]);
  });
});
