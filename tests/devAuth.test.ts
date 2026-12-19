import { describe, expect, test } from "vitest";
import { api } from "../convex/_generated/api";
import { setup } from "./helpers";

describe("dev test login guard", () => {
  test("refuses when ALLOW_TEST_LOGIN is absent", async () => {
    const t = setup();
    await expect(t.mutation(api.devAuth.assertTestLoginAllowed, {})).rejects.toThrow(/disabled/);
  });

  test("refuses when the deployment is not a dev deployment", async () => {
    const t = setup();
    process.env.ALLOW_TEST_LOGIN = "true";
    process.env.CONVEX_DEPLOYMENT = "prod:something";
    process.env.QA_TEST_EMAIL = "qa@example.com";
    try {
      await expect(t.mutation(api.devAuth.assertTestLoginAllowed, {})).rejects.toThrow(/dev deployment/);
    } finally {
      delete process.env.ALLOW_TEST_LOGIN;
      delete process.env.CONVEX_DEPLOYMENT;
      delete process.env.QA_TEST_EMAIL;
    }
  });

  test("allows on dev when the flag is set", async () => {
    const t = setup();
    process.env.ALLOW_TEST_LOGIN = "true";
    process.env.CONVEX_DEPLOYMENT = "dev:example";
    process.env.QA_TEST_EMAIL = "qa@example.com";
    try {
      const result = await t.mutation(api.devAuth.assertTestLoginAllowed, {});
      expect(result.email).toBe("qa@example.com");
    } finally {
      delete process.env.ALLOW_TEST_LOGIN;
      delete process.env.CONVEX_DEPLOYMENT;
      delete process.env.QA_TEST_EMAIL;
    }
  });
});
