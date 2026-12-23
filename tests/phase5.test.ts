import { createHmac } from "node:crypto";
import { afterEach, describe, expect, test, vi } from "vitest";
import { api, internal } from "../convex/_generated/api";
import { decrypt, encrypt } from "../convex/lib/crypto";
import { verifyPaystackSignature } from "../convex/lib/paystack";
import { buildLeadsCsv } from "../convex/lib/csv";
import {
  WHATSAPP_WINDOW_CLOSED_MESSAGE,
  WHATSAPP_WINDOW_MS,
  isWithinServiceWindow,
  normalizeOwnerPhone,
  parseInboundMessages,
  verifyChallenge,
  verifyMetaSignature,
  whatsAppErrorMessage,
} from "../convex/lib/whatsapp";
import { addMember, asUser, createUser, createWorkspaceFor, setup } from "./helpers";

const TEST_ENCRYPTION_KEY = Buffer.from(new Uint8Array(32).fill(7)).toString("base64");

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

function stubWhatsAppConfig() {
  vi.stubEnv("META_APP_ID", "app-123");
  vi.stubEnv("META_APP_SECRET", "secret-456");
  vi.stubEnv("META_APP_CONFIG_ID", "config-789");
  vi.stubEnv("META_VERIFY_TOKEN", "verify-000");
  vi.stubEnv("ENCRYPTION_KEY", TEST_ENCRYPTION_KEY);
}

function clearWhatsAppConfig() {
  vi.stubEnv("META_APP_ID", "");
  vi.stubEnv("META_APP_SECRET", "");
  vi.stubEnv("META_APP_CONFIG_ID", "");
  vi.stubEnv("META_VERIFY_TOKEN", "");
  vi.stubEnv("ENCRYPTION_KEY", "");
}

function mockMetaFetch(body: unknown, status = 200) {
  const fn = vi.fn(async () =>
    new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } }),
  );
  vi.stubGlobal("fetch", fn);
  return fn;
}

async function storeSecret(t: ReturnType<typeof setup>, workspaceId: string, channelId: string, token: string) {
  const payload = await encrypt(token, TEST_ENCRYPTION_KEY);
  await t.run(async (ctx) => {
    await ctx.db.insert("channelSecrets", {
      workspaceId: workspaceId as never,
      ownerRef: channelId,
      ciphertext: payload.ciphertext,
      iv: payload.iv,
    });
  });
}

async function seedWhatsAppConversation(
  t: ReturnType<typeof setup>,
  opts: { botId: string; workspaceId: string; lastCustomerMessageAt?: number | null },
) {
  return await t.run(async (ctx) => {
    return await ctx.db.insert("conversations", {
      botId: opts.botId as never,
      workspaceId: opts.workspaceId as never,
      channel: "whatsapp",
      externalId: "2348012345678",
      visitor: { label: "Ada", phone: "2348012345678" },
      status: "owner",
      resolvedByBot: false,
      lastMessageAt: Date.now(),
      ...(opts.lastCustomerMessageAt !== undefined
        ? { lastCustomerMessageAt: opts.lastCustomerMessageAt ?? undefined }
        : { lastCustomerMessageAt: Date.now() }),
      lastMessagePreview: "Hello",
      unreadForOwner: 0,
    });
  });
}

function sign(body: string, secret: string): string {
  return `sha256=${createHmac("sha256", secret).update(body).digest("hex")}`;
}

async function seedBot(t: ReturnType<typeof setup>) {
  const owner = await createUser(t, "amaka@example.com");
  const workspaceId = await createWorkspaceFor(t, owner, "Maison Ola");
  const seeded = await t.run(async (ctx) => {
    const id = await ctx.db.insert("bots", {
      workspaceId: workspaceId as never,
      name: "Shop assistant",
      publicKey: "pk_test_whatsapp",
      status: "live",
      personality: { tone: "friendly", languages: ["en"], greeting: "Hi!" },
      proactivity: "answer",
      rules: { avoidTopics: [], escalateOn: [] },
      widget: { accent: "#111111", position: "right", allowedDomains: ["shop.example"] },
    });
    const channelId = await ctx.db.insert("channels", {
      botId: id,
      kind: "whatsapp",
      status: "connected",
      externalAccountId: "1234567890",
      displayName: "Maison Ola WhatsApp",
    });
    return { botId: id, channelId };
  });
  return { owner, workspaceId, botId: seeded.botId, channelId: seeded.channelId };
}

describe("phase 5: WhatsApp webhook and signature check", () => {
  test("Meta signature accepts the exact HMAC and rejects tampering, wrong format, or missing secret", async () => {
    const secret = "meta-app-secret";
    const body = JSON.stringify({ entry: [] });
    await expect(verifyMetaSignature(body, sign(body, secret), secret)).resolves.toBe(true);
    await expect(verifyMetaSignature(`${body} `, sign(body, secret), secret)).resolves.toBe(false);
    await expect(verifyMetaSignature(body, sign(body, "other-secret"), secret)).resolves.toBe(false);
    await expect(verifyMetaSignature(body, "sha1=abc", secret)).resolves.toBe(false);
    await expect(verifyMetaSignature(body, null, secret)).resolves.toBe(false);
    await expect(verifyMetaSignature(body, sign(body, secret), undefined)).resolves.toBe(false);
  });

  test("webhook challenge only echoes on subscribe with the configured verify token", () => {
    const params = { mode: "subscribe", token: "verify-me", challenge: "challenge-123", verifyToken: "verify-me" };
    expect(verifyChallenge(params)).toBe("challenge-123");
    expect(verifyChallenge({ ...params, token: "wrong" })).toBeNull();
    expect(verifyChallenge({ ...params, mode: "unsubscribe" })).toBeNull();
    expect(verifyChallenge({ ...params, verifyToken: undefined })).toBeNull();
    expect(verifyChallenge({ ...params, challenge: null })).toBeNull();
  });

  test("inbound payload parser reads text messages with the sender name and maps media to plain text", () => {
    const payload = {
      entry: [
        {
          changes: [
            {
              value: {
                metadata: { phone_number_id: "1234567890" },
                contacts: [{ wa_id: "2348012345678", profile: { name: "Ada" } }],
                messages: [
                  { id: "wamid.1", from: "2348012345678", type: "text", text: { body: " How much is delivery? " } },
                  { id: "wamid.2", from: "2348012345678", type: "image", image: { id: "media-1" } },
                  { id: "wamid.3", from: "2348012345678", type: "text", text: { body: "   " } },
                ],
              },
            },
          ],
        },
      ],
    };
    const parsed = parseInboundMessages(payload);
    expect(parsed).toHaveLength(2);
    expect(parsed[0]).toEqual({
      phoneNumberId: "1234567890",
      messageId: "wamid.1",
      from: "2348012345678",
      profileName: "Ada",
      text: "How much is delivery?",
    });
    expect(parsed[1]).toMatchObject({ messageId: "wamid.2", text: "[Customer sent an image]" });
  });

  test("ingest resolves the bot by phone_number_id, creates the conversation and message, and dedupes by channelMessageId", async () => {
    const t = setup();
    const { botId } = await seedBot(t);
    const message = {
      phoneNumberId: "1234567890",
      messageId: "wamid.1",
      from: "2348012345678",
      profileName: "Ada",
      text: "How much is delivery?",
    };
    const first = await t.mutation(internal.channels.whatsappInternal.ingestMessage, message);
    expect(first.status).toBe("answer");
    expect(first.conversationId).toBeTruthy();

    const conversations = await t.run(async (ctx) => ctx.db.query("conversations").collect());
    expect(conversations).toHaveLength(1);
    expect(conversations[0]).toMatchObject({
      botId,
      channel: "whatsapp",
      externalId: "2348012345678",
      status: "open",
      lastMessagePreview: "How much is delivery?",
      visitor: { label: "Ada", phone: "2348012345678" },
    });

    const messages = await t.run(async (ctx) => ctx.db.query("messages").collect());
    expect(messages).toHaveLength(1);
    expect(messages[0]).toMatchObject({
      conversationId: first.conversationId,
      botId,
      role: "customer",
      content: "How much is delivery?",
      channelMessageId: "wamid.1",
    });

    const duplicate = await t.mutation(internal.channels.whatsappInternal.ingestMessage, message);
    expect(duplicate.status).toBe("duplicate");
    const afterDedupe = await t.run(async (ctx) => ctx.db.query("messages").collect());
    expect(afterDedupe).toHaveLength(1);
  });

  test("a second message from the same wa_id reuses the conversation", async () => {
    const t = setup();
    const { botId } = await seedBot(t);
    const first = await t.mutation(internal.channels.whatsappInternal.ingestMessage, {
      phoneNumberId: "1234567890",
      messageId: "wamid.1",
      from: "2348012345678",
      profileName: "Ada",
      text: "How much is delivery?",
    });
    const second = await t.mutation(internal.channels.whatsappInternal.ingestMessage, {
      phoneNumberId: "1234567890",
      messageId: "wamid.2",
      from: "2348012345678",
      text: "Can I pay on delivery?",
    });
    expect(second.status).toBe("answer");
    expect(second.conversationId).toBe(first.conversationId);
    const conversations = await t.run(async (ctx) => ctx.db.query("conversations").collect());
    expect(conversations).toHaveLength(1);
    expect(conversations[0].lastMessagePreview).toBe("Can I pay on delivery?");
    const messages = await t.run(async (ctx) =>
      ctx.db
        .query("messages")
        .withIndex("by_conversation", (q) => q.eq("conversationId", first.conversationId as never))
        .collect(),
    );
    expect(messages.map((m) => m.content)).toEqual(["How much is delivery?", "Can I pay on delivery?"]);
    expect(messages.every((m) => m.botId === botId)).toBe(true);
  });

  test("messages in an owner or handoff conversation pause the bot and count as unread", async () => {
    const t = setup();
    const { workspaceId } = await seedBot(t);
    const first = await t.mutation(internal.channels.whatsappInternal.ingestMessage, {
      phoneNumberId: "1234567890",
      messageId: "wamid.1",
      from: "2348012345678",
      text: "Do you deliver to Abuja?",
    });
    await t.run(async (ctx) => {
      await ctx.db.patch(first.conversationId as never, { status: "handoff", unreadForOwner: 2 });
    });
    const paused = await t.mutation(internal.channels.whatsappInternal.ingestMessage, {
      phoneNumberId: "1234567890",
      messageId: "wamid.2",
      from: "2348012345678",
      text: "Hello?",
    });
    expect(paused.status).toBe("paused");
    const conversation = await t.run(async (ctx) => ctx.db.get(paused.conversationId as never));
    expect(conversation).toMatchObject({
      workspaceId,
      status: "handoff",
      unreadForOwner: 3,
      lastMessagePreview: "Hello?",
    });
  });

  test("unknown or disconnected phone_number_id is ignored and leaves an audit event", async () => {
    const t = setup();
    await seedBot(t);
    const result = await t.mutation(internal.channels.whatsappInternal.ingestMessage, {
      phoneNumberId: "9999999999",
      messageId: "wamid.unknown",
      from: "2348012345678",
      text: "Hello?",
    });
    expect(result.status).toBe("no_channel");
    const counts = await t.run(async (ctx) => ({
      conversations: (await ctx.db.query("conversations").collect()).length,
      messages: (await ctx.db.query("messages").collect()).length,
      events: await ctx.db.query("systemEvents").collect(),
    }));
    expect(counts.conversations).toBe(0);
    expect(counts.messages).toBe(0);
    expect(counts.events.some((e) => e.scope === "whatsapp.webhook" && e.level === "warn")).toBe(true);
  });
});

describe("phase 5: WhatsApp sending and 24-hour window rules", () => {
  test("the service window is open for 24 hours after the last customer message", () => {
    const now = 1_000_000_000_000;
    expect(isWithinServiceWindow(now - WHATSAPP_WINDOW_MS + 1, now)).toBe(true);
    expect(isWithinServiceWindow(now - WHATSAPP_WINDOW_MS, now)).toBe(false);
    expect(isWithinServiceWindow(null, now)).toBe(false);
    expect(isWithinServiceWindow(undefined, now)).toBe(false);
    expect(whatsAppErrorMessage(400, JSON.stringify({ error: { code: 131047, message: "Re-engagement" } }))).toBe(
      WHATSAPP_WINDOW_CLOSED_MESSAGE,
    );
    expect(whatsAppErrorMessage(401, "not json")).toMatch(/access token/);
    expect(whatsAppErrorMessage(400, JSON.stringify({ error: { code: 132000, message: "bad" } }))).toMatch(/template/);
    expect(whatsAppErrorMessage(500, "oops")).toMatch(/HTTP 500/);
  });

  test("sendMessage posts text inside the window with the decrypted token and stores the message", async () => {
    const t = setup();
    vi.stubEnv("ENCRYPTION_KEY", TEST_ENCRYPTION_KEY);
    const { owner, workspaceId, botId, channelId } = await seedBot(t);
    await storeSecret(t, workspaceId, channelId, "wa-token-123");
    const conversationId = await seedWhatsAppConversation(t, { botId, workspaceId });
    const fetchMock = mockMetaFetch({ messages: [{ id: "wamid.out1" }] });

    const result = await asUser(t, owner).action(api.channels.whatsapp.sendMessage, {
      conversationId: conversationId as never,
      text: "Your order is ready.",
    });
    expect(result.channelMessageId).toBe("wamid.out1");

    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("https://graph.facebook.com/v21.0/1234567890/messages");
    expect((init.headers as Record<string, string>).authorization).toBe("Bearer wa-token-123");
    expect(JSON.parse(String(init.body))).toMatchObject({
      messaging_product: "whatsapp",
      to: "2348012345678",
      type: "text",
      text: { body: "Your order is ready." },
    });

    const message = await t.run(async (ctx) => ctx.db.get(result.messageId as never));
    expect(message).toMatchObject({
      conversationId,
      role: "owner",
      content: "Your order is ready.",
      channelMessageId: "wamid.out1",
    });
    const conversation = await t.run(async (ctx) => ctx.db.get(conversationId as never));
    expect(conversation).toMatchObject({ lastMessagePreview: "Your order is ready.", unreadForOwner: 0 });
  });

  test("sendMessage refuses text after the 24-hour window without calling Meta", async () => {
    const t = setup();
    vi.stubEnv("ENCRYPTION_KEY", TEST_ENCRYPTION_KEY);
    const { owner, workspaceId, botId, channelId } = await seedBot(t);
    await storeSecret(t, workspaceId, channelId, "wa-token-123");
    const conversationId = await seedWhatsAppConversation(t, {
      botId,
      workspaceId,
      lastCustomerMessageAt: Date.now() - WHATSAPP_WINDOW_MS - 60_000,
    });
    const fetchMock = mockMetaFetch({ messages: [{ id: "never" }] });

    await expect(
      asUser(t, owner).action(api.channels.whatsapp.sendMessage, {
        conversationId: conversationId as never,
        text: "Late reply",
      }),
    ).rejects.toThrow(/24-hour window is closed/);
    expect(fetchMock).not.toHaveBeenCalled();
    const messages = await t.run(async (ctx) => ctx.db.query("messages").collect());
    expect(messages).toHaveLength(0);
  });

  test("sendTemplate posts an approved template outside the window", async () => {
    const t = setup();
    vi.stubEnv("ENCRYPTION_KEY", TEST_ENCRYPTION_KEY);
    const { owner, workspaceId, botId, channelId } = await seedBot(t);
    await storeSecret(t, workspaceId, channelId, "wa-token-123");
    const conversationId = await seedWhatsAppConversation(t, {
      botId,
      workspaceId,
      lastCustomerMessageAt: Date.now() - WHATSAPP_WINDOW_MS - 60_000,
    });
    const fetchMock = mockMetaFetch({ messages: [{ id: "wamid.tpl1" }] });

    const result = await asUser(t, owner).action(api.channels.whatsapp.sendTemplate, {
      conversationId: conversationId as never,
      templateName: "order_update",
      languageCode: "en_US",
      bodyParams: ["Ada"],
    });
    expect(result.channelMessageId).toBe("wamid.tpl1");
    const [, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(JSON.parse(String(init.body))).toMatchObject({
      messaging_product: "whatsapp",
      to: "2348012345678",
      type: "template",
      template: {
        name: "order_update",
        language: { code: "en_US" },
        components: [{ type: "body", parameters: [{ type: "text", text: "Ada" }] }],
      },
    });
    const message = await t.run(async (ctx) => ctx.db.get(result.messageId as never));
    expect(message).toMatchObject({ role: "owner", content: "[Template: order_update]" });
  });

  test("sendMessage enforces authz, channel state, and a stored token", async () => {
    const t = setup();
    vi.stubEnv("ENCRYPTION_KEY", TEST_ENCRYPTION_KEY);
    const { owner, workspaceId, botId, channelId } = await seedBot(t);
    const conversationId = await seedWhatsAppConversation(t, { botId, workspaceId });
    mockMetaFetch({ messages: [{ id: "wamid.out" }] });

    const outsider = await createUser(t, "bob@example.com");
    await expect(
      asUser(t, outsider).action(api.channels.whatsapp.sendMessage, {
        conversationId: conversationId as never,
        text: "Hi",
      }),
    ).rejects.toThrow(/access/);

    const viewer = await createUser(t, "viewer@example.com");
    await addMember(t, workspaceId, viewer, "viewer");
    await expect(
      asUser(t, viewer).action(api.channels.whatsapp.sendMessage, {
        conversationId: conversationId as never,
        text: "Hi",
      }),
    ).rejects.toThrow(/permission/);

    await expect(
      asUser(t, owner).action(api.channels.whatsapp.sendMessage, {
        conversationId: conversationId as never,
        text: "Hi",
      }),
    ).rejects.toThrow(/not connected yet/);

    await storeSecret(t, workspaceId, channelId, "wa-token-123");
    await t.run(async (ctx) => {
      await ctx.db.patch(channelId as never, { status: "disconnected" });
    });
    await expect(
      asUser(t, owner).action(api.channels.whatsapp.sendMessage, {
        conversationId: conversationId as never,
        text: "Hi",
      }),
    ).rejects.toThrow(/not connected/);
  });

  test("ownerReply checks the WhatsApp window and stores in-window replies", async () => {
    const t = setup();
    vi.stubEnv("ENCRYPTION_KEY", TEST_ENCRYPTION_KEY);
    const { owner, workspaceId, botId, channelId } = await seedBot(t);
    await storeSecret(t, workspaceId, channelId, "wa-token-123");
    const staleId = await seedWhatsAppConversation(t, {
      botId,
      workspaceId,
      lastCustomerMessageAt: Date.now() - WHATSAPP_WINDOW_MS - 60_000,
    });
    await expect(
      asUser(t, owner).mutation(api.conversations.ownerReply, {
        conversationId: staleId as never,
        content: "Late reply",
      }),
    ).rejects.toThrow(/24-hour window is closed/);

    const freshId = await seedWhatsAppConversation(t, { botId, workspaceId });
    const result = await asUser(t, owner).mutation(api.conversations.ownerReply, {
      conversationId: freshId as never,
      content: "On it now.",
    });
    const message = await t.run(async (ctx) => ctx.db.get(result.messageId));
    expect(message).toMatchObject({ role: "owner", content: "On it now." });
  });

  test("deliverMessage sends a stored bot reply and records failures in the transcript", async () => {
    const t = setup();
    vi.stubEnv("ENCRYPTION_KEY", TEST_ENCRYPTION_KEY);
    const { workspaceId, botId, channelId } = await seedBot(t);
    await storeSecret(t, workspaceId, channelId, "wa-token-123");
    const freshId = await seedWhatsAppConversation(t, { botId, workspaceId });
    const messageId = await t.run(async (ctx) =>
      ctx.db.insert("messages", {
        conversationId: freshId as never,
        botId: botId as never,
        role: "bot" as const,
        content: "Delivery costs ₦2,000.",
      }),
    );
    const fetchMock = mockMetaFetch({ messages: [{ id: "wamid.bot1" }] });

    const delivered = await t.action(internal.channels.whatsappInternal.deliverMessage, {
      conversationId: freshId as never,
      messageId: messageId as never,
    });
    expect(delivered.sent).toBe(true);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const sent = await t.run(async (ctx) => ctx.db.get(messageId as never));
    expect(sent).toMatchObject({ channelMessageId: "wamid.bot1" });

    const staleId = await seedWhatsAppConversation(t, {
      botId,
      workspaceId,
      lastCustomerMessageAt: Date.now() - WHATSAPP_WINDOW_MS - 60_000,
    });
    const staleMessageId = await t.run(async (ctx) =>
      ctx.db.insert("messages", {
        conversationId: staleId as never,
        botId: botId as never,
        role: "bot" as const,
        content: "A late answer",
      }),
    );
    const failed = await t.action(internal.channels.whatsappInternal.deliverMessage, {
      conversationId: staleId as never,
      messageId: staleMessageId as never,
    });
    expect(failed.sent).toBe(false);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const staleMessages = await t.run(async (ctx) =>
      ctx.db
        .query("messages")
        .withIndex("by_conversation", (q) => q.eq("conversationId", staleId as never))
        .collect(),
    );
    expect(staleMessages.some((m) => m.role === "system" && /24-hour window is closed/.test(m.content))).toBe(true);
    const events = await t.run(async (ctx) => ctx.db.query("systemEvents").collect());
    expect(events.some((e) => e.scope === "whatsapp.send")).toBe(true);
  });
});

describe("phase 5: WhatsApp connect flow", () => {
  async function seedPlainBot(t: ReturnType<typeof setup>) {
    const owner = await createUser(t, "amaka@example.com");
    const workspaceId = await createWorkspaceFor(t, owner, "Maison Ola");
    const botId = await asUser(t, owner).mutation(api.bots.create, {
      workspaceId: workspaceId as never,
      name: "Shop assistant",
    });
    return { owner, workspaceId, botId };
  }

  test("overview reports missing config, exposes non-secret IDs when ready, and requires workspace access", async () => {
    const t = setup();
    clearWhatsAppConfig();
    const { owner, botId } = await seedPlainBot(t);
    const notReady = await asUser(t, owner).query(api.channels.whatsapp.overview, { botId });
    expect(notReady.configured).toBe(false);
    expect(notReady.missing).toEqual(
      expect.arrayContaining(["META_APP_ID", "META_APP_SECRET", "META_APP_CONFIG_ID", "ENCRYPTION_KEY"]),
    );
    expect(notReady.channel).toBeNull();
    expect(notReady.role).toBe("owner");

    stubWhatsAppConfig();
    const ready = await asUser(t, owner).query(api.channels.whatsapp.overview, { botId });
    expect(ready.configured).toBe(true);
    expect(ready.missing).toEqual([]);
    expect(ready.appId).toBe("app-123");
    expect(ready.configId).toBe("config-789");
    expect(ready.lastActivityAt).toBeNull();

    const outsider = await createUser(t, "bob@example.com");
    await expect(
      asUser(t, outsider).query(api.channels.whatsapp.overview, { botId }),
    ).rejects.toThrow(/access/);
  });

  test("connect refuses when not configured and writes no channel", async () => {
    const t = setup();
    clearWhatsAppConfig();
    const { owner, botId } = await seedPlainBot(t);
    await expect(
      asUser(t, owner).action(api.channels.whatsapp.connect, {
        botId,
        code: "signup-code",
        phoneNumberId: "1234567890",
      }),
    ).rejects.toThrow(/WhatsApp is not configured/);
    const counts = await t.run(async (ctx) => ({
      channels: (await ctx.db.query("channels").collect()).length,
      secrets: (await ctx.db.query("channelSecrets").collect()).length,
    }));
    expect(counts).toEqual({ channels: 0, secrets: 0 });
  });

  test("connect exchanges the code, stores the encrypted token, and reconnect updates the same rows", async () => {
    const t = setup();
    stubWhatsAppConfig();
    const { owner, workspaceId, botId } = await seedPlainBot(t);
    const responses = [
      { access_token: "wa-live-token" },
      { display_phone_number: "+234 801 234 5678", verified_name: "Maison Ola" },
      { access_token: "wa-live-token-2" },
      { display_phone_number: "+234 801 000 0000", verified_name: "Maison Ola Lagos" },
    ];
    const fetchMock = vi.fn(async () =>
      new Response(JSON.stringify(responses.shift()), {
        status: 200,
        headers: { "content-type": "application/json" },
      }),
    );
    vi.stubGlobal("fetch", fetchMock);

    const first = await asUser(t, owner).action(api.channels.whatsapp.connect, {
      botId: botId as never,
      code: "signup-code",
      phoneNumberId: "1234567890",
    });
    expect(first).toMatchObject({
      phoneNumberId: "1234567890",
      displayName: "Maison Ola (+234 801 234 5678)",
    });
    const [exchangeUrl, profileUrl] = (fetchMock.mock.calls as unknown as Array<[string]>).map((call) =>
      String(call[0]),
    );
    expect(exchangeUrl).toContain("https://graph.facebook.com/v21.0/oauth/access_token?");
    expect(exchangeUrl).toContain("client_id=app-123");
    expect(exchangeUrl).toContain("client_secret=secret-456");
    expect(exchangeUrl).toContain("code=signup-code");
    expect(profileUrl).toContain("https://graph.facebook.com/v21.0/1234567890?");
    expect(profileUrl).toContain("access_token=wa-live-token");

    const state = await t.run(async (ctx) => {
      const channels = await ctx.db.query("channels").collect();
      const secrets = await ctx.db.query("channelSecrets").collect();
      const activity = await ctx.db.query("activity").collect();
      return { channels, secrets, activity };
    });
    expect(state.channels).toHaveLength(1);
    expect(state.channels[0]).toMatchObject({
      botId,
      kind: "whatsapp",
      status: "connected",
      externalAccountId: "1234567890",
      displayName: "Maison Ola (+234 801 234 5678)",
    });
    expect(state.channels[0].error).toBeUndefined();
    expect(state.secrets).toHaveLength(1);
    expect(state.secrets[0]).toMatchObject({ workspaceId, ownerRef: state.channels[0]._id });
    expect(state.secrets[0].ciphertext).not.toContain("wa-live-token");
    expect(await decrypt(state.secrets[0], TEST_ENCRYPTION_KEY)).toBe("wa-live-token");
    expect(state.activity.some((a) => a.action === "channel.connected")).toBe(true);

    const second = await asUser(t, owner).action(api.channels.whatsapp.connect, {
      botId: botId as never,
      code: "signup-code-2",
      phoneNumberId: "2222222222",
    });
    expect(second.displayName).toBe("Maison Ola Lagos (+234 801 000 0000)");
    const after = await t.run(async (ctx) => ({
      channels: await ctx.db.query("channels").collect(),
      secrets: await ctx.db.query("channelSecrets").collect(),
    }));
    expect(after.channels).toHaveLength(1);
    expect(after.channels[0]).toMatchObject({
      status: "connected",
      externalAccountId: "2222222222",
      displayName: "Maison Ola Lagos (+234 801 000 0000)",
    });
    expect(after.secrets).toHaveLength(1);
    expect(await decrypt(after.secrets[0], TEST_ENCRYPTION_KEY)).toBe("wa-live-token-2");
  });

  test("connect resolves the phone number from the WABA when signup shares only waba_id", async () => {
    const t = setup();
    stubWhatsAppConfig();
    const { owner, botId } = await seedPlainBot(t);
    const responses = [
      { access_token: "wa-live-token" },
      {
        data: [
          { id: "9876543210", display_phone_number: "+234 801 111 2222", verified_name: "Maison Ola" },
        ],
      },
      { display_phone_number: "+234 801 111 2222", verified_name: "Maison Ola" },
    ];
    const fetchMock = vi.fn(async () =>
      new Response(JSON.stringify(responses.shift()), {
        status: 200,
        headers: { "content-type": "application/json" },
      }),
    );
    vi.stubGlobal("fetch", fetchMock);

    const result = await asUser(t, owner).action(api.channels.whatsapp.connect, {
      botId: botId as never,
      code: "signup-code",
      wabaId: "5555555555",
    });
    expect(result).toMatchObject({
      phoneNumberId: "9876543210",
      displayName: "Maison Ola (+234 801 111 2222)",
    });
    const urls = (fetchMock.mock.calls as unknown as Array<[string]>).map((call) => String(call[0]));
    expect(urls[1]).toContain("https://graph.facebook.com/v21.0/5555555555/phone_numbers?");
    expect(urls[1]).toContain("access_token=wa-live-token");

    const state = await t.run(async (ctx) => ({
      channels: await ctx.db.query("channels").collect(),
      secrets: await ctx.db.query("channelSecrets").collect(),
    }));
    expect(state.channels).toHaveLength(1);
    expect(state.channels[0]).toMatchObject({
      kind: "whatsapp",
      status: "connected",
      externalAccountId: "9876543210",
    });
    expect(state.secrets).toHaveLength(1);
  });

  test("a WABA without phone numbers fails with a readable error", async () => {
    const t = setup();
    stubWhatsAppConfig();
    const { owner, botId } = await seedPlainBot(t);
    const responses = [{ access_token: "wa-live-token" }, { data: [] }];
    const fetchMock = vi.fn(async () =>
      new Response(JSON.stringify(responses.shift()), {
        status: 200,
        headers: { "content-type": "application/json" },
      }),
    );
    vi.stubGlobal("fetch", fetchMock);

    await expect(
      asUser(t, owner).action(api.channels.whatsapp.connect, {
        botId: botId as never,
        code: "signup-code",
        wabaId: "5555555555",
      }),
    ).rejects.toThrow(/no phone number/);
    const state = await t.run(async (ctx) => ({
      channels: await ctx.db.query("channels").collect(),
      secrets: await ctx.db.query("channelSecrets").collect(),
    }));
    expect(state.channels).toHaveLength(1);
    expect(state.channels[0]).toMatchObject({ status: "error" });
    expect(state.channels[0].error).toMatch(/no phone number/);
    expect(state.secrets).toHaveLength(0);
  });

  test("a failed connect stores a readable error and enforces editor access", async () => {
    const t = setup();
    stubWhatsAppConfig();
    const { owner, workspaceId, botId } = await seedPlainBot(t);
    mockMetaFetch({ error: { message: "Invalid verification code" } }, 400);

    const outsider = await createUser(t, "bob@example.com");
    await expect(
      asUser(t, outsider).action(api.channels.whatsapp.connect, {
        botId,
        code: "signup-code",
        phoneNumberId: "1234567890",
      }),
    ).rejects.toThrow(/access/);
    const viewer = await createUser(t, "viewer@example.com");
    await addMember(t, workspaceId, viewer, "viewer");
    await expect(
      asUser(t, viewer).action(api.channels.whatsapp.connect, {
        botId,
        code: "signup-code",
        phoneNumberId: "1234567890",
      }),
    ).rejects.toThrow(/permission/);

    await expect(
      asUser(t, owner).action(api.channels.whatsapp.connect, {
        botId,
        code: "signup-code",
        phoneNumberId: "1234567890",
      }),
    ).rejects.toThrow(/WhatsApp could not connect: Invalid verification code/);
    const state = await t.run(async (ctx) => ({
      channels: await ctx.db.query("channels").collect(),
      secrets: await ctx.db.query("channelSecrets").collect(),
      events: await ctx.db.query("systemEvents").collect(),
    }));
    expect(state.channels).toHaveLength(1);
    expect(state.channels[0]).toMatchObject({ status: "error" });
    expect(state.channels[0].error).toContain("Invalid verification code");
    expect(state.secrets).toHaveLength(0);
    expect(state.events.some((e) => e.scope === "whatsapp.connect" && e.level === "warn")).toBe(true);
  });

  test("disconnect clears the token, flips status to disconnected, and stops webhook ingest", async () => {
    const t = setup();
    const { owner, workspaceId, botId, channelId } = await seedBot(t);
    await storeSecret(t, workspaceId, channelId, "wa-token-123");

    const viewer = await createUser(t, "viewer@example.com");
    await addMember(t, workspaceId, viewer, "viewer");
    await expect(
      asUser(t, viewer).mutation(api.channels.whatsapp.disconnect, { botId: botId as never }),
    ).rejects.toThrow(/permission/);

    const result = await asUser(t, owner).mutation(api.channels.whatsapp.disconnect, {
      botId: botId as never,
    });
    expect(result.disconnected).toBe(true);
    const state = await t.run(async (ctx) => ({
      channel: await ctx.db.get(channelId as never),
      secrets: await ctx.db.query("channelSecrets").collect(),
      activity: await ctx.db.query("activity").collect(),
    }));
    expect(state.channel).toMatchObject({ status: "disconnected" });
    expect((state.channel as { error?: string }).error).toBeUndefined();
    expect(state.secrets).toHaveLength(0);
    expect(state.activity.some((a) => a.action === "channel.disconnected")).toBe(true);

    const ingest = await t.mutation(internal.channels.whatsappInternal.ingestMessage, {
      phoneNumberId: "1234567890",
      messageId: "wamid.after-disconnect",
      from: "2348012345678",
      text: "Hello?",
    });
    expect(ingest.status).toBe("no_channel");
  });
});

describe("phase 5: catalog and product fact mirroring", () => {
  async function seedCatalogBot(t: ReturnType<typeof setup>) {
    const owner = await createUser(t, "amaka@example.com");
    const workspaceId = await createWorkspaceFor(t, owner, "Maison Ola");
    const botId = await asUser(t, owner).mutation(api.bots.create, {
      workspaceId: workspaceId as never,
      name: "Shop assistant",
    });
    return { owner, workspaceId, botId };
  }

  test("upsert creates a product with a confirmed mirrored fact and updates both on edit", async () => {
    const t = setup();
    const { owner, botId } = await seedCatalogBot(t);
    const created = await asUser(t, owner).mutation(api.products.upsert, {
      botId, name: "Ankara wrap dress", priceKobo: 2_500_000, available: true,
      description: "Sizes 8 to 16, cotton wax print.",
    });
    const first = await t.run(async (ctx) => ({
      product: await ctx.db.get(created.productId),
      facts: await ctx.db.query("facts").collect(),
      activity: await ctx.db.query("activity").collect(),
    }));
    expect(first.product).toMatchObject({
      name: "Ankara wrap dress",
      priceKobo: 2_500_000,
      available: true,
      description: "Sizes 8 to 16, cotton wax print.",
    });
    expect(first.facts).toHaveLength(1);
    expect(first.facts[0]).toMatchObject({
      _id: (first.product as { factId: string }).factId,
      botId,
      category: "products",
      status: "confirmed",
      origin: "manual",
      statement: "Ankara wrap dress costs ₦25,000. Sizes 8 to 16, cotton wax print.",
    });
    expect(first.activity.some((a) => a.action === "product.created")).toBe(true);

    await asUser(t, owner).mutation(api.products.upsert, {
      productId: created.productId,
      botId,
      name: "Ankara wrap dress",
      priceKobo: 3_000_000,
      available: false,
    });
    const second = await t.run(async (ctx) => ({
      product: await ctx.db.get(created.productId),
      facts: await ctx.db.query("facts").collect(),
      activity: await ctx.db.query("activity").collect(),
    }));
    expect(second.product).toMatchObject({ priceKobo: 3_000_000, available: false });
    expect(second.facts).toHaveLength(1);
    expect(second.facts[0]).toMatchObject({
      statement: "Ankara wrap dress is currently unavailable.",
      status: "confirmed",
    });
    expect(second.activity.some((a) => a.action === "product.updated")).toBe(true);

    const listed = await asUser(t, owner).query(api.products.list, { botId });
    expect(listed.role).toBe("owner");
    expect(listed.products).toHaveLength(1);
    expect(listed.products[0]).toMatchObject({
      name: "Ankara wrap dress",
      priceKobo: 3_000_000,
      available: false,
    });
  });

  test("remove deletes the product and its mirrored confirmed fact", async () => {
    const t = setup();
    const { owner, botId } = await seedCatalogBot(t);
    const { productId } = await asUser(t, owner).mutation(api.products.upsert, {
      botId, name: "Shea butter 250g", priceKobo: 450_000, available: true,
    });
    const removed = await asUser(t, owner).mutation(api.products.remove, { productId });
    expect(removed.removed).toBe(true);
    const counts = await t.run(async (ctx) => ({
      products: (await ctx.db.query("products").collect()).length,
      facts: (await ctx.db.query("facts").collect()).length,
      activity: await ctx.db.query("activity").collect(),
    }));
    expect(counts.products).toBe(0);
    expect(counts.facts).toBe(0);
    expect(counts.activity.some((a) => a.action === "product.removed")).toBe(true);
  });

  test("catalog functions enforce workspace authz and validate input", async () => {
    const t = setup();
    const { owner, workspaceId, botId } = await seedCatalogBot(t);
    const viewer = await createUser(t, "viewer@example.com");
    await addMember(t, workspaceId, viewer, "viewer");
    const outsider = await createUser(t, "bob@example.com");

    await expect(asUser(t, viewer).query(api.products.list, { botId })).resolves.toMatchObject({ role: "viewer" });
    await expect(
      asUser(t, viewer).mutation(api.products.upsert, {
        botId, name: "No", priceKobo: 100, available: true,
      }),
    ).rejects.toThrow(/permission/);
    await expect(asUser(t, outsider).query(api.products.list, { botId })).rejects.toThrow(/access/);
    await expect(asUser(t, outsider).mutation(api.products.generateImageUploadUrl, { botId })).rejects.toThrow(/access/);

    await expect(
      asUser(t, owner).mutation(api.products.upsert, { botId, name: "  ", priceKobo: 100, available: true }),
    ).rejects.toThrow(/product name/);
    await expect(
      asUser(t, owner).mutation(api.products.upsert, { botId, name: "Bag", priceKobo: -5, available: true }),
    ).rejects.toThrow(/price/);
    await expect(
      asUser(t, owner).mutation(api.products.upsert, { botId, name: "Bag", priceKobo: 10.5, available: true }),
    ).rejects.toThrow(/price/);

    const other = await seedCatalogBot(t);
    const { productId } = await asUser(t, other.owner).mutation(api.products.upsert, {
      botId: other.botId, name: "Other workspace bag", priceKobo: 500_000, available: true,
    });
    await expect(
      asUser(t, owner).mutation(api.products.upsert, {
        botId, productId: productId as never, name: "Hijack", priceKobo: 100, available: true,
      }),
    ).rejects.toThrow(/Product not found/);
    await expect(
      asUser(t, owner).mutation(api.products.remove, { productId: productId as never }),
    ).rejects.toThrow(/access|Product not found/);
  });
});

describe("phase 5: Paystack payment links", () => {
  const PAYSTACK_KEY = "sk_test_1234567890abcdef";

  async function seedPaymentConversation(
    t: ReturnType<typeof setup>,
    opts: { botId: string; workspaceId: string; email?: string },
  ) {
    return await t.run(async (ctx) => {
      return await ctx.db.insert("conversations", {
        botId: opts.botId as never,
        workspaceId: opts.workspaceId as never,
        channel: "widget",
        visitor: {
          label: "Ada",
          ...(opts.email ? { email: opts.email } : { phone: "2348012345678" }),
        },
        status: "owner",
        resolvedByBot: false,
        lastMessageAt: Date.now(),
        lastMessagePreview: "Hello",
        unreadForOwner: 0,
      });
    });
  }

  async function seedPaymentBot(t: ReturnType<typeof setup>) {
    const owner = await createUser(t, "amaka@example.com");
    const workspaceId = await createWorkspaceFor(t, owner, "Maison Ola");
    const botId = await asUser(t, owner).mutation(api.bots.create, {
      workspaceId: workspaceId as never,
      name: "Shop assistant",
    });
    return { owner, workspaceId, botId };
  }

  test("Paystack webhook signature accepts the exact HMAC-SHA512 and rejects tampering or a missing secret", async () => {
    const secret = "sk_test_secret";
    const body = JSON.stringify({ event: "charge.success", data: { reference: "ref" } });
    const signature = createHmac("sha512", secret).update(body).digest("hex");
    await expect(verifyPaystackSignature(body, signature, secret)).resolves.toBe(true);
    await expect(verifyPaystackSignature(`${body} `, signature, secret)).resolves.toBe(false);
    await expect(verifyPaystackSignature(body, createHmac("sha512", "other").update(body).digest("hex"), secret)).resolves.toBe(false);
    await expect(verifyPaystackSignature(body, "abc", secret)).resolves.toBe(false);
    await expect(verifyPaystackSignature(body, null, secret)).resolves.toBe(false);
    await expect(verifyPaystackSignature(body, signature, undefined)).resolves.toBe(false);
  });

  test("saveKey verifies the key with a test call, encrypts it, and enforces editor access", async () => {
    const t = setup();
    vi.stubEnv("ENCRYPTION_KEY", TEST_ENCRYPTION_KEY);
    const { owner, workspaceId } = await seedPaymentBot(t);
    const viewer = await createUser(t, "viewer@example.com");
    await addMember(t, workspaceId, viewer, "viewer");
    const outsider = await createUser(t, "bob@example.com");

    const fetchMock = mockMetaFetch({ status: true, data: [] });
    await expect(
      asUser(t, owner).action(api.payments.saveKey, { workspaceId: workspaceId as never, key: "not-a-key" }),
    ).rejects.toThrow(/Paystack secret key/);
    expect(fetchMock).not.toHaveBeenCalled();
    await expect(
      asUser(t, viewer).action(api.payments.saveKey, { workspaceId: workspaceId as never, key: PAYSTACK_KEY }),
    ).rejects.toThrow(/permission/);
    await expect(
      asUser(t, outsider).action(api.payments.saveKey, { workspaceId: workspaceId as never, key: PAYSTACK_KEY }),
    ).rejects.toThrow(/access/);

    mockMetaFetch({ status: false, message: "Invalid key" }, 401);
    await expect(
      asUser(t, owner).action(api.payments.saveKey, { workspaceId: workspaceId as never, key: PAYSTACK_KEY }),
    ).rejects.toThrow(/Paystack rejected the key/);
    const afterBad = await t.run(async (ctx) => ctx.db.query("channelSecrets").collect());
    expect(afterBad).toHaveLength(0);

    const goodFetch = mockMetaFetch({ status: true, data: [] });
    const result = await asUser(t, owner).action(api.payments.saveKey, {
      workspaceId: workspaceId as never,
      key: PAYSTACK_KEY,
    });
    expect(result.configured).toBe(true);
    const [url, init] = goodFetch.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("https://api.paystack.co/balance");
    expect((init.headers as Record<string, string>).authorization).toBe(`Bearer ${PAYSTACK_KEY}`);
    const state = await t.run(async (ctx) => ({
      secrets: await ctx.db.query("channelSecrets").collect(),
      activity: await ctx.db.query("activity").collect(),
    }));
    expect(state.secrets).toHaveLength(1);
    expect(state.secrets[0]).toMatchObject({ workspaceId, ownerRef: "paystack" });
    expect(state.secrets[0].ciphertext).not.toContain(PAYSTACK_KEY);
    expect(await decrypt(state.secrets[0], TEST_ENCRYPTION_KEY)).toBe(PAYSTACK_KEY);
    expect(state.activity.some((a) => a.action === "payments.connected")).toBe(true);

    const settings = await asUser(t, owner).query(api.payments.settings, { workspaceId: workspaceId as never });
    expect(settings).toMatchObject({ configured: true, role: "owner" });
  });

  test("createLink initializes Paystack, stores a pending link, and posts the URL in the conversation", async () => {
    const t = setup();
    vi.stubEnv("ENCRYPTION_KEY", TEST_ENCRYPTION_KEY);
    const { owner, workspaceId, botId } = await seedPaymentBot(t);
    await storeSecret(t, workspaceId, "paystack", PAYSTACK_KEY);
    const conversationId = await seedPaymentConversation(t, {
      botId, workspaceId, email: "ada@example.com",
    });
    const fetchMock = mockMetaFetch({
      status: true,
      data: { authorization_url: "https://checkout.paystack.com/abc", access_code: "abc", reference: "parley_ref" },
    });

    const created = await asUser(t, owner).action(api.payments.createLink, {
      conversationId: conversationId as never,
      amountKobo: 250_000,
    });
    expect(created).toMatchObject({ url: "https://checkout.paystack.com/abc", reference: "parley_ref" });
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("https://api.paystack.co/transaction/initialize");
    expect((init.headers as Record<string, string>).authorization).toBe(`Bearer ${PAYSTACK_KEY}`);
    const body = JSON.parse(String(init.body)) as {
      email: string;
      amount: number;
      reference: string;
      metadata: { conversationId: string; botId: string };
    };
    expect(body).toMatchObject({
      email: "ada@example.com",
      amount: 250_000,
      metadata: { conversationId, botId },
    });
    expect(body.reference).toMatch(/^parley_/);

    const state = await t.run(async (ctx) => ({
      links: await ctx.db.query("paymentLinks").collect(),
      messages: await ctx.db.query("messages").collect(),
      activity: await ctx.db.query("activity").collect(),
      conversations: await ctx.db.query("conversations").collect(),
    }));
    expect(state.links).toHaveLength(1);
    expect(state.links[0]).toMatchObject({
      conversationId,
      botId,
      workspaceId,
      amountKobo: 250_000,
      reference: "parley_ref",
      url: "https://checkout.paystack.com/abc",
      status: "pending",
    });
    expect(state.messages.some((m) => m.role === "owner" && m.content === "Pay here: https://checkout.paystack.com/abc")).toBe(true);
    expect(state.conversations[0].lastMessagePreview).toBe("Pay here: https://checkout.paystack.com/abc");
    expect(state.activity.some((a) => a.action === "payment.link_created")).toBe(true);

    const product = await asUser(t, owner).mutation(api.products.upsert, {
      botId, name: "Ankara wrap dress", priceKobo: 2_500_000, available: true,
    });
    const productFetch = mockMetaFetch({
      status: true,
      data: { authorization_url: "https://checkout.paystack.com/prod", reference: "parley_prod" },
    });
    await asUser(t, owner).action(api.payments.createLink, {
      conversationId: conversationId as never,
      productId: product.productId as never,
    });
    const [, productInit] = productFetch.mock.calls[0] as unknown as [string, RequestInit];
    expect(JSON.parse(String(productInit.body))).toMatchObject({ amount: 2_500_000 });
    const productLink = await t.run(async (ctx) =>
      ctx.db.query("paymentLinks").withIndex("by_reference", (q) => q.eq("reference", "parley_prod")).first(),
    );
    expect(productLink).toMatchObject({ productId: product.productId, amountKobo: 2_500_000 });
  });

  test("createLink uses a placeholder email, reports Paystack errors, and enforces authz", async () => {
    const t = setup();
    vi.stubEnv("ENCRYPTION_KEY", TEST_ENCRYPTION_KEY);
    const { owner, workspaceId, botId } = await seedPaymentBot(t);
    const conversationId = await seedPaymentConversation(t, { botId, workspaceId });

    await expect(
      asUser(t, owner).action(api.payments.createLink, {
        conversationId: conversationId as never,
        amountKobo: 250_000,
      }),
    ).rejects.toThrow(/Paystack is not connected/);

    await storeSecret(t, workspaceId, "paystack", PAYSTACK_KEY);
    const viewer = await createUser(t, "viewer@example.com");
    await addMember(t, workspaceId, viewer, "viewer");
    const outsider = await createUser(t, "bob@example.com");
    await expect(
      asUser(t, viewer).action(api.payments.createLink, {
        conversationId: conversationId as never,
        amountKobo: 250_000,
      }),
    ).rejects.toThrow(/permission/);
    await expect(
      asUser(t, outsider).action(api.payments.createLink, {
        conversationId: conversationId as never,
        amountKobo: 250_000,
      }),
    ).rejects.toThrow(/access/);

    mockMetaFetch({ status: false, message: "Invalid amount" }, 400);
    await expect(
      asUser(t, owner).action(api.payments.createLink, {
        conversationId: conversationId as never,
        amountKobo: 250_000,
      }),
    ).rejects.toThrow(/Paystack could not create the link: Invalid amount/);
    await expect(
      asUser(t, owner).action(api.payments.createLink, {
        conversationId: conversationId as never,
        amountKobo: 50,
      }),
    ).rejects.toThrow(/at least/);

    const fetchMock = mockMetaFetch({
      status: true,
      data: { authorization_url: "https://checkout.paystack.com/x", reference: "parley_x" },
    });
    await asUser(t, owner).action(api.payments.createLink, {
      conversationId: conversationId as never,
      amountKobo: 250_000,
    });
    const [, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(JSON.parse(String(init.body))).toMatchObject({
      email: `${conversationId}@pay.parley.invalid`,
    });
    const links = await t.run(async (ctx) => ctx.db.query("paymentLinks").collect());
    expect(links).toHaveLength(1);
  });

  test("webhook updates a link to paid with a transcript line and activity, and failed charges mark the link failed", async () => {
    const t = setup();
    vi.stubEnv("ENCRYPTION_KEY", TEST_ENCRYPTION_KEY);
    const { workspaceId, botId } = await seedPaymentBot(t);
    await storeSecret(t, workspaceId, "paystack", PAYSTACK_KEY);
    const conversationId = await seedPaymentConversation(t, { botId, workspaceId });

    const context = await t.query(internal.paymentsInternal.webhookContext, { botId });
    expect(context?.secret).toBeTruthy();
    expect(await decrypt(context!.secret!, TEST_ENCRYPTION_KEY)).toBe(PAYSTACK_KEY);

    await t.mutation(internal.paymentsInternal.recordLink, {
      conversationId: conversationId as never,
      botId: botId as never,
      workspaceId: workspaceId as never,
      amountKobo: 250_000,
      reference: "ref_paid",
      url: "https://checkout.paystack.com/paid",
    });
    const paid = await t.mutation(internal.paymentsInternal.applyWebhook, {
      event: "charge.success",
      reference: "ref_paid",
      amountKobo: 250_000,
    });
    expect(paid).toEqual({ updated: true, status: "paid" });
    const again = await t.mutation(internal.paymentsInternal.applyWebhook, {
      event: "charge.success",
      reference: "ref_paid",
      amountKobo: 250_000,
    });
    expect(again).toEqual({ updated: false, status: "paid" });

    await t.mutation(internal.paymentsInternal.recordLink, {
      conversationId: conversationId as never,
      botId: botId as never,
      workspaceId: workspaceId as never,
      amountKobo: 500_000,
      reference: "ref_failed",
      url: "https://checkout.paystack.com/failed",
    });
    const failed = await t.mutation(internal.paymentsInternal.applyWebhook, {
      event: "charge.failed",
      reference: "ref_failed",
    });
    expect(failed).toEqual({ updated: true, status: "failed" });

    const state = await t.run(async (ctx) => ({
      links: await ctx.db.query("paymentLinks").collect(),
      messages: await ctx.db.query("messages").collect(),
      activity: await ctx.db.query("activity").collect(),
    }));
    const paidLink = state.links.find((l) => l.reference === "ref_paid");
    expect(paidLink).toMatchObject({ status: "paid" });
    expect(paidLink?.paidAt).toBeTypeOf("number");
    expect(state.links.find((l) => l.reference === "ref_failed")).toMatchObject({ status: "failed" });
    const paidLines = state.messages.filter((m) => m.role === "system" && m.content === "Payment received: ₦2,500.");
    expect(paidLines).toHaveLength(1);
    expect(state.activity.some((a) => a.action === "payment.paid")).toBe(true);
  });
});

describe("phase 5: leads, CSV export, and Google Sheets sync", () => {
  const SHEETS_URL = "https://script.google.com/macros/s/TEST_DEPLOYMENT/exec";

  async function seedLead(
    t: ReturnType<typeof setup>,
    opts: { botId: string; workspaceId: string; name?: string; phone?: string; email?: string; message?: string },
  ) {
    return await t.run(async (ctx) => {
      const conversationId = await ctx.db.insert("conversations", {
        botId: opts.botId as never,
        workspaceId: opts.workspaceId as never,
        channel: "widget",
        visitor: {
          label: opts.name ?? "Customer",
          ...(opts.name ? { name: opts.name } : {}),
          ...(opts.phone ? { phone: opts.phone } : {}),
          ...(opts.email ? { email: opts.email } : {}),
        },
        status: "handoff",
        resolvedByBot: false,
        lastMessageAt: Date.now(),
        lastMessagePreview: opts.message ?? "Hello",
        unreadForOwner: 1,
      });
      if (opts.message) {
        await ctx.db.insert("messages", {
          conversationId,
          botId: opts.botId as never,
          role: "customer",
          content: opts.message,
        });
      }
      const leadId = await ctx.db.insert("leads", {
        botId: opts.botId as never,
        workspaceId: opts.workspaceId as never,
        conversationId,
        ...(opts.name ? { name: opts.name } : {}),
        ...(opts.phone ? { phone: opts.phone } : {}),
        ...(opts.email ? { email: opts.email } : {}),
      });
      return { conversationId, leadId };
    });
  }

  async function seedLeadBot(t: ReturnType<typeof setup>) {
    const owner = await createUser(t, "amaka@example.com");
    const workspaceId = await createWorkspaceFor(t, owner, "Maison Ola");
    const botId = await asUser(t, owner).mutation(api.bots.create, {
      workspaceId: workspaceId as never,
      name: "Shop assistant",
    });
    return { owner, workspaceId, botId };
  }

  test("list returns lead rows with first message, bot name, status, and supports search and filters", async () => {
    const t = setup();
    const { owner, workspaceId, botId } = await seedLeadBot(t);
    await seedLead(t, {
      botId, workspaceId, name: "Ada Obi", phone: "2348012345678", message: "Do you deliver to Abuja?",
    });
    await seedLead(t, {
      botId, workspaceId, name: "Tunde Bello", email: "tunde@example.com", message: "What sizes do you have?",
    });

    const all = await asUser(t, owner).query(api.leads.list, { workspaceId: workspaceId as never });
    expect(all.role).toBe("owner");
    expect(all.items).toHaveLength(2);
    const ada = all.items.find((row) => row.name === "Ada Obi");
    expect(ada).toMatchObject({
      phone: "2348012345678",
      botName: "Shop assistant",
      firstMessage: "Do you deliver to Abuja?",
      conversationStatus: "handoff",
    });
    expect(ada?.createdAt).toBeTypeOf("number");
    expect(ada?.syncedToSheetAt).toBeUndefined();

    const searched = await asUser(t, owner).query(api.leads.list, {
      workspaceId: workspaceId as never,
      search: "abuja",
    });
    expect(searched.items).toHaveLength(1);
    expect(searched.items[0].name).toBe("Ada Obi");

    const viewer = await createUser(t, "viewer@example.com");
    await addMember(t, workspaceId, viewer, "viewer");
    const viewerRows = await asUser(t, viewer).query(api.leads.list, { workspaceId: workspaceId as never });
    expect(viewerRows.role).toBe("viewer");
    expect(viewerRows.items).toHaveLength(2);

    const outsider = await createUser(t, "bob@example.com");
    await expect(
      asUser(t, outsider).query(api.leads.list, { workspaceId: workspaceId as never }),
    ).rejects.toThrow(/access/);
  });

  test("CSV builder escapes special characters and exportCsv returns the filtered rows", async () => {
    const csv = buildLeadsCsv([
      {
        name: 'Ada "The Boss" Obi',
        phone: "2348012345678",
        email: "ada@example.com",
        note: "Line one\nline two, with comma",
        botName: "Shop assistant",
        firstMessage: "Do you deliver?",
        createdAt: 1_700_000_000_000,
      },
    ]);
    const lines = csv.split("\r\n");
    expect(lines[0]).toBe("Name,Phone,Email,Note,Bot,First message,Created,Synced to Google Sheets");
    expect(lines[1]).toContain('"Ada ""The Boss"" Obi"');
    expect(lines[1]).toContain('"Line one\nline two, with comma"');
    expect(lines[1]).toContain("2023-11-14T22:13:20.000Z");

    const t = setup();
    const { workspaceId, botId } = await seedLeadBot(t);
    await seedLead(t, { botId, workspaceId, name: "Ada Obi", phone: "2348012345678", message: "Do you deliver?" });
    const viewer = await createUser(t, "viewer@example.com");
    await addMember(t, workspaceId, viewer, "viewer");
    const result = await asUser(t, viewer).action(api.leads.exportCsv, {
      workspaceId: workspaceId as never,
    });
    expect(result.filename).toMatch(/^parley-leads-\d{4}-\d{2}-\d{2}\.csv$/);
    expect(result.rowCount).toBe(1);
    expect(result.csv).toContain("Ada Obi");
    expect(result.csv).toContain("Do you deliver?");
    expect(result.csv).toContain("Shop assistant");

    const outsider = await createUser(t, "bob@example.com");
    await expect(
      asUser(t, outsider).action(api.leads.exportCsv, { workspaceId: workspaceId as never }),
    ).rejects.toThrow(/access/);
  });

  test("saveSheetWebhook stores the encrypted URL and enforces editor access", async () => {
    const t = setup();
    vi.stubEnv("ENCRYPTION_KEY", TEST_ENCRYPTION_KEY);
    const { owner, workspaceId } = await seedLeadBot(t);
    const viewer = await createUser(t, "viewer@example.com");
    await addMember(t, workspaceId, viewer, "viewer");
    const outsider = await createUser(t, "bob@example.com");

    await expect(
      asUser(t, owner).action(api.leads.saveSheetWebhook, { workspaceId: workspaceId as never, url: "https://example.com/hook" }),
    ).rejects.toThrow(/Apps Script web app URL/);
    await expect(
      asUser(t, viewer).action(api.leads.saveSheetWebhook, { workspaceId: workspaceId as never, url: SHEETS_URL }),
    ).rejects.toThrow(/permission/);
    await expect(
      asUser(t, outsider).action(api.leads.saveSheetWebhook, { workspaceId: workspaceId as never, url: SHEETS_URL }),
    ).rejects.toThrow(/access/);

    const saved = await asUser(t, owner).action(api.leads.saveSheetWebhook, {
      workspaceId: workspaceId as never,
      url: SHEETS_URL,
    });
    expect(saved.configured).toBe(true);
    const state = await t.run(async (ctx) => ({
      secrets: await ctx.db.query("channelSecrets").collect(),
      activity: await ctx.db.query("activity").collect(),
    }));
    expect(state.secrets).toHaveLength(1);
    expect(state.secrets[0]).toMatchObject({ workspaceId, ownerRef: "sheets" });
    expect(state.secrets[0].ciphertext).not.toContain("script.google.com");
    expect(await decrypt(state.secrets[0], TEST_ENCRYPTION_KEY)).toBe(SHEETS_URL);
    expect(state.activity.some((a) => a.action === "leads.sheets_connected")).toBe(true);
    const settings = await asUser(t, owner).query(api.leads.settings, { workspaceId: workspaceId as never });
    expect(settings).toMatchObject({ configured: true, role: "owner" });
  });

  test("syncToSheet posts rows, sets syncedToSheetAt, and leaves leads untouched on failure", async () => {
    const t = setup();
    vi.stubEnv("ENCRYPTION_KEY", TEST_ENCRYPTION_KEY);
    const { owner, workspaceId, botId } = await seedLeadBot(t);
    const first = await seedLead(t, {
      botId, workspaceId, name: "Ada Obi", phone: "2348012345678", message: "Do you deliver?",
    });

    await expect(
      asUser(t, owner).action(api.leads.syncToSheet, { workspaceId: workspaceId as never }),
    ).rejects.toThrow(/not connected/);

    await asUser(t, owner).action(api.leads.saveSheetWebhook, {
      workspaceId: workspaceId as never,
      url: SHEETS_URL,
    });
    const viewer = await createUser(t, "viewer@example.com");
    await addMember(t, workspaceId, viewer, "viewer");
    await expect(
      asUser(t, viewer).action(api.leads.syncToSheet, { workspaceId: workspaceId as never }),
    ).rejects.toThrow(/permission/);

    const fetchMock = mockMetaFetch({ ok: true });
    const synced = await asUser(t, owner).action(api.leads.syncToSheet, {
      workspaceId: workspaceId as never,
    });
    expect(synced.synced).toBe(1);
    expect(synced.syncedAt).toBeTypeOf("number");
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe(SHEETS_URL);
    expect(init.method).toBe("POST");
    const body = JSON.parse(String(init.body)) as {
      source: string;
      rows: Array<{ name: string; phone: string; bot: string; firstMessage: string; conversationId: string }>;
    };
    expect(body.source).toBe("parley");
    expect(body.rows).toHaveLength(1);
    expect(body.rows[0]).toMatchObject({
      name: "Ada Obi",
      phone: "2348012345678",
      bot: "Shop assistant",
      firstMessage: "Do you deliver?",
      conversationId: first.conversationId,
    });
    const afterFirst = await t.run(async (ctx) => ({
      lead: await ctx.db.get(first.leadId),
      activity: await ctx.db.query("activity").collect(),
    }));
    expect(afterFirst.lead).toMatchObject({ syncedToSheetAt: synced.syncedAt });
    expect(afterFirst.activity.some((a) => a.action === "leads.synced_to_sheet")).toBe(true);

    const second = await seedLead(t, {
      botId, workspaceId, name: "Tunde Bello", email: "tunde@example.com", message: "What sizes?",
    });
    vi.stubGlobal("fetch", vi.fn(async () => new Response("error", { status: 500 })));
    await expect(
      asUser(t, owner).action(api.leads.syncToSheet, { workspaceId: workspaceId as never }),
    ).rejects.toThrow(/Google Sheets returned an error/);
    const afterFailure = await t.run(async (ctx) => ctx.db.get(second.leadId));
    expect(afterFailure?.syncedToSheetAt).toBeUndefined();

    const secondFetch = mockMetaFetch({ ok: true });
    const resynced = await asUser(t, owner).action(api.leads.syncToSheet, {
      workspaceId: workspaceId as never,
    });
    expect(resynced.synced).toBe(2);
    const [, secondInit] = secondFetch.mock.calls[0] as unknown as [string, RequestInit];
    expect((JSON.parse(String(secondInit.body)) as { rows: unknown[] }).rows).toHaveLength(2);
    const leads = await t.run(async (ctx) => ctx.db.query("leads").collect());
    expect(leads.every((lead) => lead.syncedToSheetAt === resynced.syncedAt)).toBe(true);
  });
});

describe("phase 5: owner WhatsApp alerts", () => {
  async function optInOwner(
    t: ReturnType<typeof setup>,
    userId: string,
    phone = "+2348012345678",
  ) {
    await t.run(async (ctx) => {
      const profile = await ctx.db
        .query("userProfiles")
        .withIndex("by_user", (q) => q.eq("userId", userId as never))
        .unique();
      const notify = { email: true, whatsapp: true, inApp: true };
      if (profile) await ctx.db.patch(profile._id, { whatsappNumber: phone, notify });
      else {
        await ctx.db.insert("userProfiles", {
          userId: userId as never,
          whatsappNumber: phone,
          notify,
        });
      }
    });
  }

  test("normalizeOwnerPhone converts local and international numbers and rejects bad input", () => {
    expect(normalizeOwnerPhone("+234 801 234 5678")).toBe("2348012345678");
    expect(normalizeOwnerPhone("08012345678")).toBe("2348012345678");
    expect(normalizeOwnerPhone("2348012345678")).toBe("2348012345678");
    expect(normalizeOwnerPhone("0801")).toBeNull();
    expect(normalizeOwnerPhone("call me")).toBeNull();
  });

  test("handoff sends an approved WhatsApp template to the owner and skips email", async () => {
    const t = setup();
    vi.stubEnv("ENCRYPTION_KEY", TEST_ENCRYPTION_KEY);
    vi.stubEnv("WHATSAPP_OWNER_TEMPLATE", "handoff_alert");
    vi.stubEnv("WHATSAPP_OWNER_TEMPLATE_LANG", "en_US");
    vi.stubEnv("SITE_URL", "https://app.parley.test");
    vi.stubEnv("RESEND_API_KEY", "");
    const { owner, workspaceId, botId, channelId } = await seedBot(t);
    await storeSecret(t, workspaceId, channelId, "wa-token-123");
    await optInOwner(t, owner);
    const conversationId = await seedWhatsAppConversation(t, { botId, workspaceId });
    const fetchMock = mockMetaFetch({ messages: [{ id: "wamid.alert1" }] });

    const result = await t.action(internal.ownerAlerts.notifyHandoff, {
      workspaceId: workspaceId as never,
      botId: botId as never,
      conversationId,
      question: "Do you deliver to Abuja?",
    });
    expect(result).toEqual({ whatsapp: 1, email: false, inApp: 1 });

    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("https://graph.facebook.com/v21.0/1234567890/messages");
    expect((init.headers as Record<string, string>).authorization).toBe("Bearer wa-token-123");
    const body = JSON.parse(String(init.body)) as {
      to: string;
      type: string;
      template: { name: string; language: { code: string }; components: Array<{ parameters: Array<{ text: string }> }> };
    };
    expect(body.to).toBe("2348012345678");
    expect(body.type).toBe("template");
    expect(body.template.name).toBe("handoff_alert");
    expect(body.template.language.code).toBe("en_US");
    expect(body.template.components[0].parameters.map((p) => p.text)).toEqual([
      "Maison Ola",
      "Do you deliver to Abuja?",
      `https://app.parley.test/app/inbox/${conversationId}`,
    ]);

    const notifications = await t.run(async (ctx) => ctx.db.query("notifications").collect());
    expect(notifications).toHaveLength(1);
    expect(notifications[0]).toMatchObject({
      userId: owner,
      type: "handoff",
      title: "A customer needs your answer",
      body: "Do you deliver to Abuja?",
      href: `/app/inbox/${conversationId}`,
    });
  });

  test("falls back to email and in-app when the template is missing", async () => {
    const t = setup();
    vi.stubEnv("ENCRYPTION_KEY", TEST_ENCRYPTION_KEY);
    vi.stubEnv("WHATSAPP_OWNER_TEMPLATE", "");
    vi.stubEnv("SITE_URL", "https://app.parley.test");
    vi.stubEnv("RESEND_API_KEY", "re_test_key");
    const { owner, workspaceId, botId, channelId } = await seedBot(t);
    await storeSecret(t, workspaceId, channelId, "wa-token-123");
    await optInOwner(t, owner);
    const conversationId = await seedWhatsAppConversation(t, { botId, workspaceId });
    const fetchMock = mockMetaFetch({ id: "email_1" });

    const result = await t.action(internal.ownerAlerts.notifyHandoff, {
      workspaceId: workspaceId as never,
      botId: botId as never,
      conversationId,
      question: "Can I pay on delivery?",
    });
    expect(result).toEqual({ whatsapp: 0, email: true, inApp: 1 });

    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("https://api.resend.com/emails");
    const body = JSON.parse(String(init.body)) as { to: string[]; html: string };
    expect(body.to).toEqual(["amaka@example.com"]);
    expect(body.html).toContain("Can I pay on delivery?");
    expect(body.html).toContain(`https://app.parley.test/app/inbox/${conversationId}`);

    const notifications = await t.run(async (ctx) => ctx.db.query("notifications").collect());
    expect(notifications).toHaveLength(1);
  });

  test("keeps the in-app alert when WhatsApp keys and email keys are both missing", async () => {
    const t = setup();
    vi.stubEnv("ENCRYPTION_KEY", "");
    vi.stubEnv("WHATSAPP_OWNER_TEMPLATE", "");
    vi.stubEnv("SITE_URL", "");
    vi.stubEnv("RESEND_API_KEY", "");
    const { owner, workspaceId, botId } = await seedBot(t);
    await optInOwner(t, owner);
    const conversationId = await seedWhatsAppConversation(t, { botId, workspaceId });
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);

    const result = await t.action(internal.ownerAlerts.notifyHandoff, {
      workspaceId: workspaceId as never,
      botId: botId as never,
      conversationId,
      question: "Are you open today?",
    });
    expect(result).toEqual({ whatsapp: 0, email: false, inApp: 1 });
    expect(fetchMock).not.toHaveBeenCalled();
    const notifications = await t.run(async (ctx) => ctx.db.query("notifications").collect());
    expect(notifications).toHaveLength(1);
    expect(notifications[0]).toMatchObject({ userId: owner, type: "handoff" });
  });

  test("falls back to email and logs a warning when Meta rejects the template", async () => {
    const t = setup();
    vi.stubEnv("ENCRYPTION_KEY", TEST_ENCRYPTION_KEY);
    vi.stubEnv("WHATSAPP_OWNER_TEMPLATE", "handoff_alert");
    vi.stubEnv("SITE_URL", "https://app.parley.test");
    vi.stubEnv("RESEND_API_KEY", "re_test_key");
    const { owner, workspaceId, botId, channelId } = await seedBot(t);
    await storeSecret(t, workspaceId, channelId, "wa-token-123");
    await optInOwner(t, owner);
    const conversationId = await seedWhatsAppConversation(t, { botId, workspaceId });
    const fetchMock = vi.fn(async (input: string | URL) => {
      const url = String(input);
      if (url.includes("graph.facebook.com")) {
        return new Response(JSON.stringify({ error: { message: "Template not approved" } }), { status: 400 });
      }
      return new Response(JSON.stringify({ id: "email_2" }), { status: 200 });
    });
    vi.stubGlobal("fetch", fetchMock);

    const result = await t.action(internal.ownerAlerts.notifyHandoff, {
      workspaceId: workspaceId as never,
      botId: botId as never,
      conversationId,
      question: "Do you have this in blue?",
    });
    expect(result).toEqual({ whatsapp: 0, email: true, inApp: 1 });
    expect(fetchMock).toHaveBeenCalledTimes(2);
    const urls = fetchMock.mock.calls.map((call) => String(call[0]));
    expect(urls[0]).toContain("graph.facebook.com");
    expect(urls[1]).toBe("https://api.resend.com/emails");
    const events = await t.run(async (ctx) => ctx.db.query("systemEvents").collect());
    expect(
      events.some(
        (event) =>
          event.scope === "owner.alerts" &&
          event.level === "warn" &&
          event.message.includes("Template not approved"),
      ),
    ).toBe(true);
    const notifications = await t.run(async (ctx) => ctx.db.query("notifications").collect());
    expect(notifications).toHaveLength(1);
  });

  test("owners set their WhatsApp number and toggle alerts; authz and validation hold", async () => {
    const t = setup();
    const owner = await createUser(t, "amaka@example.com");
    await createWorkspaceFor(t, owner, "Maison Ola");

    await expect(t.mutation(api.users.updateNotify, { whatsapp: true })).rejects.toThrow(/Sign in/);
    await expect(
      asUser(t, owner).mutation(api.users.updateNotify, { whatsappNumber: "0801", whatsapp: true }),
    ).rejects.toThrow(/phone number/i);
    await expect(
      asUser(t, owner).mutation(api.users.updateNotify, { whatsapp: true }),
    ).rejects.toThrow(/Add a WhatsApp number/);

    const saved = await asUser(t, owner).mutation(api.users.updateNotify, {
      whatsappNumber: "08012345678",
      whatsapp: true,
    });
    expect(saved.whatsappNumber).toBe("+2348012345678");
    expect(saved.notify).toEqual({ email: true, whatsapp: true, inApp: true });
    const me = await asUser(t, owner).query(api.users.me, {});
    expect(me.whatsappNumber).toBe("+2348012345678");
    expect(me.notify.whatsapp).toBe(true);

    const cleared = await asUser(t, owner).mutation(api.users.updateNotify, {
      whatsappNumber: "",
      whatsapp: false,
    });
    expect(cleared).toEqual({
      whatsappNumber: null,
      notify: { email: true, whatsapp: false, inApp: true },
    });
    const profile = await t.run(async (ctx) =>
      ctx.db
        .query("userProfiles")
        .withIndex("by_user", (q) => q.eq("userId", owner as never))
        .unique(),
    );
    expect(profile?.whatsappNumber).toBeUndefined();
  });
});
