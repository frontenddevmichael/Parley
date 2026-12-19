import { describe, expect, test } from "vitest";
import { decrypt, encrypt } from "../convex/lib/crypto";
import { formatNaira, formatNairaCompact, formatRelative, periodKey, dayKey } from "../convex/lib/format";

const KEY = "MDEyMzQ1Njc4OWFiY2RlZjAxMjM0NTY3ODlhYmNkZWY=";

describe("crypto", () => {
  test("encrypt then decrypt round-trips", async () => {
    const payload = await encrypt("whatsapp-secret-token", KEY);
    expect(payload.ciphertext).not.toContain("whatsapp");
    expect(await decrypt(payload, KEY)).toBe("whatsapp-secret-token");
  });

  test("decrypt fails with the wrong key", async () => {
    const payload = await encrypt("secret", KEY);
    const wrongKey = "YWJjZGVmZ2hpamtsbW5vcHFyc3R1dnd4eXoxMjM0NTU=";
    await expect(decrypt(payload, wrongKey)).rejects.toThrow();
  });

  test("rejects a key that is not 32 bytes", async () => {
    await expect(encrypt("secret", "c2hvcnQ=")).rejects.toThrow(/32 bytes/);
  });
});

describe("format", () => {
  test("formats kobo as Naira", () => {
    expect(formatNaira(250000)).toBe("₦2,500");
    expect(formatNaira(0)).toBe("₦0");
    expect(formatNaira(18500000)).toBe("₦185,000");
    expect(formatNaira(12550)).toBe("₦125.50");
  });

  test("compact format keeps small values exact", () => {
    expect(formatNairaCompact(250000)).toBe("₦2,500");
    expect(formatNairaCompact(1850000000)).toBe("₦18.5m");
  });

  test("relative time", () => {
    const now = 1_700_000_000_000;
    expect(formatRelative(now - 10_000, now)).toBe("just now");
    expect(formatRelative(now - 2 * 3600_000, now)).toBe("2h ago");
    expect(formatRelative(now - 3 * 86400_000, now)).toBe("3d ago");
  });

  test("period and day keys use the workspace time zone", () => {
    const ts = Date.UTC(2026, 0, 1, 0, 30);
    expect(periodKey(ts, "Africa/Lagos")).toBe("2026-01");
    expect(dayKey(ts, "Africa/Lagos")).toBe("2026-01-01");
  });
});
