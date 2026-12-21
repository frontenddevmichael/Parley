import { describe, expect, test } from "vitest";
import { friendlyError } from "../src/lib/errors";

describe("friendlyError", () => {
  test("keeps the message and drops Convex transport noise and stack frames", () => {
    const raw =
      "[CONVEX A(assistant:ask)] [Request ID: 45a3fceea7095ad1] Server Error\n" +
      "Uncaught Error: Parley has reached today's model limit. Try again later. " +
      "at async handler (../convex/assistant.ts:188:10) Called by client";
    expect(friendlyError(new Error(raw), "fallback")).toBe(
      "Parley has reached today's model limit. Try again later.",
    );
  });

  test("falls back when there is nothing readable", () => {
    expect(friendlyError(undefined, "Could not do that.")).toBe("Could not do that.");
    expect(friendlyError(new Error("   "), "Could not do that.")).toBe("Could not do that.");
  });
});
