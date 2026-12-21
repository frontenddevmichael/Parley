import { afterEach, describe, expect, test, vi } from "vitest";
import { api, internal } from "../convex/_generated/api";
import { decrypt, encrypt } from "../convex/lib/crypto";
import {
  INSTAGRAM_WINDOW_CLOSED_MESSAGE,
  instagramErrorMessage,
  parseInboundInstagramMessages,
} from "../convex/lib/instagram";
import { WHATSAPP_WINDOW_MS } from "../convex/lib/whatsapp";
import { addMember, asUser, createUser, createWorkspaceFor, setup } from "./helpers";

const TEST_ENCRYPTION_KEY = Buffer.from(new Uint8Array(32).fill(7)).toString("base64");
const IG_ACCOUNT_ID = "17841400000000000";

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

function stubInstagramConfig() {
  vi.stubEnv("META_APP_ID", "app-123");
  vi.stubEnv("META_APP_SECRET", "secret-456");
  vi.stubEnv("META_IG_CONFIG_ID", "ig-config-789");
  vi.stubEnv("META_VERIFY_TOKEN", "verify-000");
  vi.stubEnv("ENCRYPTION_KEY", TEST_ENCRYPTION_KEY);
}

function clearInstagramConfig() {
  vi.stubEnv("META_APP_ID", "");
  vi.stubEnv("META_APP_SECRET", "");
  vi.stubEnv("META_IG_CONFIG_ID", "");
  vi.stubEnv("META_APP_CONFIG_ID", "");
  vi.stubEnv("META_VERIFY_TOKEN", "");
  vi.stubEnv("ENCRYPTION_KEY", "");
}

function mockMetaFetch(body: unknown, status = 200) {
  const fn = vi.fn(async () =>
    new Response(JSON.stringify(body), {
      status,
      headers: { "content-type": "application/json" },
    }),
  );
  vi.stubGlobal("fetch", fn);
  return fn;
}

async function seedBot(t: ReturnType<typeof setup>) {
  const owner = await createUser(t, "amaka@example.com");
  const workspaceId = await createWorkspaceFor(t, owner, "Maison Ola");
  const seeded = await t.run(async (ctx) => {
    const botId = await ctx.db.insert("bots", {
      workspaceId: workspaceId as never,
      name: "Shop assistant",
      publicKey: "pk_test_instagram",
      status: "live",
      personality: { tone: "friendly", languages: ["en"], greeting: "Hi!" },
      proactivity: "answer",
      rules: { avoidTopics: [], escalateOn: [] },
      widget: { accent: "#111111", position: "right", allowedDomains: ["shop.example"] },
    });
    const channelId = await ctx.db.insert("channels", {
      botId,
      kind: "instagram",
      status: "connected",
      externalAccountId: IG_ACCOUNT_ID,
      displayName: "@maisonola",
    });
    return { botId, channelId };
  });
  return { owner, workspaceId, botId: seeded.botId, channelId: seeded.channelId };
}

async function seedPlainBot(t: ReturnType<typeof setup>) {
  const owner = await createUser(t, "amaka@example.com");
  const workspaceId = await createWorkspaceFor(t, owner, "Maison Ola");
  const botId = await asUser(t, owner).mutation(api.bots.create, {
    workspaceId: workspaceId as never,
    name: "Shop assistant",
  });
  return { owner, workspaceId, botId };
}

async function storeSecret(
  t: ReturnType<typeof setup>,
  workspaceId: string,
  channelId: string,
  token: string,
) {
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

async function seedInstagramConversation(
  t: ReturnType<typeof setup>,
  opts: { botId: string; workspaceId: string; lastCustomerMessageAt?: number | null },
) {
  return await t.run(async (ctx) => {
    return await ctx.db.insert("conversations", {
      botId: opts.botId as never,
      workspaceId: opts.workspaceId as never,
      channel: "instagram",
      externalId: "igsid-123",
      visitor: { label: "Ada" },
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

describe("phase 7: Instagram webhook and parser", () => {
  test("parser reads messaging and changes formats, skips echoes and other fields, and maps attachments", () => {
    const payload = {
      object: "instagram",
      entry: [
        {
          id: IG_ACCOUNT_ID,
          messaging: [
            {
              sender: { id: "igsid-1", name: "Ada" },
              recipient: { id: IG_ACCOUNT_ID },
              message: { mid: "ig.1", text: " How much is delivery? " },
            },
            {
              sender: { id: "igsid-1" },
              recipient: { id: IG_ACCOUNT_ID },
              message: { mid: "ig.echo", is_echo: true, text: "Echo from the business" },
            },
            {
              sender: { id: "igsid-1" },
              recipient: { id: IG_ACCOUNT_ID },
              message: { mid: "ig.2", attachments: [{ type: "image" }] },
            },
            {
              sender: { id: "igsid-1" },
              recipient: { id: IG_ACCOUNT_ID },
              message: { mid: "ig.empty" },
            },
          ],
        },
        {
          id: IG_ACCOUNT_ID,
          changes: [
            {
              field: "messages",
              value: {
                sender: { id: "igsid-2" },
                recipient: { id: IG_ACCOUNT_ID },
                message: { mid: "ig.3", text: "Do you deliver to Abuja?" },
              },
            },
            {
              field: "reactions",
              value: {
                sender: { id: "igsid-2" },
                message: { mid: "ig.4", text: "ignored" },
              },
            },
          ],
        },
      ],
    };
    const parsed = parseInboundInstagramMessages(payload);
    expect(parsed).toHaveLength(3);
    expect(parsed[0]).toEqual({
      accountId: IG_ACCOUNT_ID,
      messageId: "ig.1",
      from: "igsid-1",
      profileName: "Ada",
      text: "How much is delivery?",
    });
    expect(parsed[1]).toEqual({
      accountId: IG_ACCOUNT_ID,
      messageId: "ig.2",
      from: "igsid-1",
      text: "[Customer sent an attachment]",
    });
    expect(parsed[2]).toEqual({
      accountId: IG_ACCOUNT_ID,
      messageId: "ig.3",
      from: "igsid-2",
      text: "Do you deliver to Abuja?",
    });
    expect(parseInboundInstagramMessages(null)).toEqual([]);
    expect(parseInboundInstagramMessages({ entry: "nope" })).toEqual([]);
  });

  test("error helper maps the window, token, unavailable and generic failures", () => {
    expect(
      instagramErrorMessage(400, JSON.stringify({ error: { code: 10, error_subcode: 2534022, message: "Outside window" } })),
    ).toBe(INSTAGRAM_WINDOW_CLOSED_MESSAGE);
    expect(
      instagramErrorMessage(400, JSON.stringify({ error: { code: 10, message: "This message is sent outside of allowed window." } })),
    ).toBe(INSTAGRAM_WINDOW_CLOSED_MESSAGE);
    expect(instagramErrorMessage(401, "{}")).toMatch(/access token/);
    expect(instagramErrorMessage(400, JSON.stringify({ error: { code: 190, message: "Invalid OAuth" } }))).toMatch(
      /access token/,
    );
    expect(instagramErrorMessage(400, JSON.stringify({ error: { code: 551, message: "Unavailable" } }))).toMatch(
      /not available/,
    );
    expect(instagramErrorMessage(500, "oops")).toMatch(/HTTP 500/);
    expect(instagramErrorMessage(400, JSON.stringify({ error: { message: "Bad request detail" } }))).toMatch(
      /Bad request detail/,
    );
  });

  test("ingest resolves the bot by account id, stores the DM, dedupes, reuses the chat and pauses on handoff", async () => {
    const t = setup();
    const { botId, workspaceId } = await seedBot(t);
    const message = {
      accountId: IG_ACCOUNT_ID,
      messageId: "ig.m1",
      from: "igsid-123",
      profileName: "Ada",
      text: "How much is delivery?",
    };
    const first = await t.mutation(internal.channels.instagramInternal.ingestMessage, message);
    expect(first.status).toBe("answer");
    expect(first.conversationId).toBeTruthy();

    const conversations = await t.run(async (ctx) => ctx.db.query("conversations").collect());
    expect(conversations).toHaveLength(1);
    expect(conversations[0]).toMatchObject({
      botId,
      workspaceId,
      channel: "instagram",
      externalId: "igsid-123",
      status: "open",
      lastMessagePreview: "How much is delivery?",
      visitor: { label: "Ada" },
    });
    const messages = await t.run(async (ctx) => ctx.db.query("messages").collect());
    expect(messages).toHaveLength(1);
    expect(messages[0]).toMatchObject({
      conversationId: first.conversationId,
      botId,
      role: "customer",
      content: "How much is delivery?",
      channelMessageId: "ig.m1",
    });

    expect(await t.mutation(internal.channels.instagramInternal.ingestMessage, message)).toMatchObject({
      status: "duplicate",
    });

    const second = await t.mutation(internal.channels.instagramInternal.ingestMessage, {
      accountId: IG_ACCOUNT_ID,
      messageId: "ig.m2",
      from: "igsid-123",
      text: "Can I pay on delivery?",
    });
    expect(second.status).toBe("answer");
    expect(second.conversationId).toBe(first.conversationId);

    await t.run(async (ctx) => {
      await ctx.db.patch(first.conversationId as never, { status: "handoff", unreadForOwner: 2 });
    });
    const paused = await t.mutation(internal.channels.instagramInternal.ingestMessage, {
      accountId: IG_ACCOUNT_ID,
      messageId: "ig.m3",
      from: "igsid-123",
      text: "Hello?",
    });
    expect(paused.status).toBe("paused");
    const afterPause = await t.run(async (ctx) => ctx.db.get(paused.conversationId as never));
    expect(afterPause).toMatchObject({
      status: "handoff",
      unreadForOwner: 3,
      lastMessagePreview: "Hello?",
    });
  });

  test("unknown or disconnected account is ignored with an audit event", async () => {
    const t = setup();
    await seedBot(t);
    const result = await t.mutation(internal.channels.instagramInternal.ingestMessage, {
      accountId: "9999999999",
      messageId: "ig.unknown",
      from: "igsid-123",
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
    expect(counts.events.some((e) => e.scope === "instagram.webhook" && e.level === "warn")).toBe(true);
  });
});

describe("phase 7: Instagram sending and 24-hour window", () => {
  test("sendMessage posts text inside the window with the decrypted token and stores the message", async () => {
    const t = setup();
    vi.stubEnv("ENCRYPTION_KEY", TEST_ENCRYPTION_KEY);
    const { owner, workspaceId, botId, channelId } = await seedBot(t);
    await storeSecret(t, workspaceId, channelId, "ig-token-123");
    const conversationId = await seedInstagramConversation(t, { botId, workspaceId });
    const fetchMock = mockMetaFetch({ recipient_id: "igsid-123", message_id: "ig.out1" });

    const result = await asUser(t, owner).action(api.channels.instagram.sendMessage, {
      conversationId: conversationId as never,
      text: "Your order is ready.",
    });
    expect(result.channelMessageId).toBe("ig.out1");
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe(`https://graph.facebook.com/v21.0/${IG_ACCOUNT_ID}/messages`);
    expect((init.headers as Record<string, string>).authorization).toBe("Bearer ig-token-123");
    expect(JSON.parse(String(init.body))).toEqual({
      recipient: { id: "igsid-123" },
      message: { text: "Your order is ready." },
    });
    const message = await t.run(async (ctx) => ctx.db.get(result.messageId as never));
    expect(message).toMatchObject({
      conversationId,
      role: "owner",
      content: "Your order is ready.",
      channelMessageId: "ig.out1",
    });
    const conversation = await t.run(async (ctx) => ctx.db.get(conversationId as never));
    expect(conversation).toMatchObject({ lastMessagePreview: "Your order is ready.", unreadForOwner: 0 });
  });

  test("sendMessage refuses text after the window without calling Meta and enforces authz and channel state", async () => {
    const t = setup();
    vi.stubEnv("ENCRYPTION_KEY", TEST_ENCRYPTION_KEY);
    const { owner, workspaceId, botId, channelId } = await seedBot(t);
    const staleId = await seedInstagramConversation(t, {
      botId,
      workspaceId,
      lastCustomerMessageAt: Date.now() - WHATSAPP_WINDOW_MS - 60_000,
    });
    const fetchMock = mockMetaFetch({ message_id: "never" });
    await storeSecret(t, workspaceId, channelId, "ig-token-123");
    await expect(
      asUser(t, owner).action(api.channels.instagram.sendMessage, {
        conversationId: staleId as never,
        text: "Late reply",
      }),
    ).rejects.toThrow(/24-hour window is closed/);
    expect(fetchMock).not.toHaveBeenCalled();
    expect((await t.run(async (ctx) => ctx.db.query("messages").collect())).length).toBe(0);

    const freshId = await seedInstagramConversation(t, { botId, workspaceId });
    const outsider = await createUser(t, "bob@example.com");
    await expect(
      asUser(t, outsider).action(api.channels.instagram.sendMessage, {
        conversationId: freshId as never,
        text: "Hi",
      }),
    ).rejects.toThrow(/access/);
    const viewer = await createUser(t, "viewer@example.com");
    await addMember(t, workspaceId, viewer, "viewer");
    await expect(
      asUser(t, viewer).action(api.channels.instagram.sendMessage, {
        conversationId: freshId as never,
        text: "Hi",
      }),
    ).rejects.toThrow(/permission/);

    await t.run(async (ctx) => {
      await ctx.db.patch(channelId as never, { status: "disconnected" });
    });
    await expect(
      asUser(t, owner).action(api.channels.instagram.sendMessage, {
        conversationId: freshId as never,
        text: "Hi",
      }),
    ).rejects.toThrow(/Instagram is not connected/);
  });

  test("ownerReply checks the Instagram window and conversations.get exposes the channel window", async () => {
    const t = setup();
    vi.stubEnv("ENCRYPTION_KEY", TEST_ENCRYPTION_KEY);
    const { owner, workspaceId, botId, channelId } = await seedBot(t);
    await storeSecret(t, workspaceId, channelId, "ig-token-123");
    const staleId = await seedInstagramConversation(t, {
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

    const freshAt = Date.now();
    const freshId = await seedInstagramConversation(t, {
      botId,
      workspaceId,
      lastCustomerMessageAt: freshAt,
    });
    const result = await asUser(t, owner).mutation(api.conversations.ownerReply, {
      conversationId: freshId as never,
      content: "On it now.",
    });
    const message = await t.run(async (ctx) => ctx.db.get(result.messageId));
    expect(message).toMatchObject({ role: "owner", content: "On it now." });

    const selected = await asUser(t, owner).query(api.conversations.get, {
      conversationId: freshId as never,
    });
    expect(selected?.whatsapp).toBeNull();
    expect(selected?.instagram).toEqual({
      connected: true,
      windowClosesAt: freshAt + WHATSAPP_WINDOW_MS,
    });

    // A disconnected channel blocks replies with a clear error.
    await t.run(async (ctx) => {
      await ctx.db.patch(channelId as never, { status: "disconnected" });
    });
    await expect(
      asUser(t, owner).mutation(api.conversations.ownerReply, {
        conversationId: freshId as never,
        content: "Still there?",
      }),
    ).rejects.toThrow(/Instagram is not connected/);
  });

  test("deliverMessage sends a stored bot reply and records failures in the transcript", async () => {
    const t = setup();
    vi.stubEnv("ENCRYPTION_KEY", TEST_ENCRYPTION_KEY);
    const { workspaceId, botId, channelId } = await seedBot(t);
    await storeSecret(t, workspaceId, channelId, "ig-token-123");
    const freshId = await seedInstagramConversation(t, { botId, workspaceId });
    const messageId = await t.run(async (ctx) =>
      ctx.db.insert("messages", {
        conversationId: freshId as never,
        botId: botId as never,
        role: "bot" as const,
        content: "Delivery costs ₦2,000.",
      }),
    );
    const fetchMock = mockMetaFetch({ recipient_id: "igsid-123", message_id: "ig.bot1" });

    const delivered = await t.action(internal.channels.instagramInternal.deliverMessage, {
      conversationId: freshId as never,
      messageId: messageId as never,
    });
    expect(delivered.sent).toBe(true);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const sent = await t.run(async (ctx) => ctx.db.get(messageId as never));
    expect(sent).toMatchObject({ channelMessageId: "ig.bot1" });

    const staleId = await seedInstagramConversation(t, {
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
    const failed = await t.action(internal.channels.instagramInternal.deliverMessage, {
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
    expect(
      staleMessages.some((m) => m.role === "system" && /24-hour window is closed/.test(m.content)),
    ).toBe(true);
    const events = await t.run(async (ctx) => ctx.db.query("systemEvents").collect());
    expect(events.some((e) => e.scope === "instagram.send")).toBe(true);
  });
});

describe("phase 7: Instagram connect flow", () => {
  test("overview reports missing config, exposes non-secret IDs when ready, and requires workspace access", async () => {
    const t = setup();
    clearInstagramConfig();
    const { owner, botId } = await seedPlainBot(t);
    const notReady = await asUser(t, owner).query(api.channels.instagram.overview, { botId });
    expect(notReady.configured).toBe(false);
    expect(notReady.missing).toEqual(
      expect.arrayContaining(["META_APP_ID", "META_APP_SECRET", "META_IG_CONFIG_ID", "ENCRYPTION_KEY"]),
    );
    expect(notReady.channel).toBeNull();
    expect(notReady.role).toBe("owner");

    stubInstagramConfig();
    const ready = await asUser(t, owner).query(api.channels.instagram.overview, { botId });
    expect(ready.configured).toBe(true);
    expect(ready.missing).toEqual([]);
    expect(ready.appId).toBe("app-123");
    expect(ready.configId).toBe("ig-config-789");
    expect(ready.lastActivityAt).toBeNull();

    const outsider = await createUser(t, "bob@example.com");
    await expect(
      asUser(t, outsider).query(api.channels.instagram.overview, { botId }),
    ).rejects.toThrow(/access/);
  });

  test("connect refuses when not configured and writes no channel", async () => {
    const t = setup();
    clearInstagramConfig();
    const { owner, botId } = await seedPlainBot(t);
    await expect(
      asUser(t, owner).action(api.channels.instagram.connect, { botId, code: "login-code" }),
    ).rejects.toThrow(/Instagram is not configured/);
    const counts = await t.run(async (ctx) => ({
      channels: (await ctx.db.query("channels").collect()).length,
      secrets: (await ctx.db.query("channelSecrets").collect()).length,
    }));
    expect(counts).toEqual({ channels: 0, secrets: 0 });
  });

  test("connect exchanges the code, finds the account, stores the encrypted token, and reconnect updates the same rows", async () => {
    const t = setup();
    stubInstagramConfig();
    const { owner, workspaceId, botId } = await seedPlainBot(t);
    const responses = [
      { access_token: "ig-live-token" },
      { data: [{ instagram_business_account: { id: IG_ACCOUNT_ID, username: "maisonola" } }] },
      { access_token: "ig-live-token-2" },
      {
        data: [
          { instagram_business_account: { id: "17841400000000001", username: "maisonola_lagos" } },
        ],
      },
    ];
    const fetchMock = vi.fn(async () =>
      new Response(JSON.stringify(responses.shift()), {
        status: 200,
        headers: { "content-type": "application/json" },
      }),
    );
    vi.stubGlobal("fetch", fetchMock);

    const first = await asUser(t, owner).action(api.channels.instagram.connect, {
      botId: botId as never,
      code: "login-code",
    });
    expect(first).toMatchObject({
      accountId: IG_ACCOUNT_ID,
      displayName: "@maisonola",
    });
    const [exchangeUrl, accountsUrl] = (
      fetchMock.mock.calls as unknown as Array<[string]>
    ).map((call) => String(call[0]));
    expect(exchangeUrl).toContain("https://graph.facebook.com/v21.0/oauth/access_token?");
    expect(exchangeUrl).toContain("client_id=app-123");
    expect(exchangeUrl).toContain("client_secret=secret-456");
    expect(exchangeUrl).toContain("code=login-code");
    expect(accountsUrl).toContain("https://graph.facebook.com/v21.0/me/accounts?");
    expect(accountsUrl).toContain("instagram_business_account");
    expect(accountsUrl).toContain("access_token=ig-live-token");

    const state = await t.run(async (ctx) => {
      const channels = await ctx.db.query("channels").collect();
      const secrets = await ctx.db.query("channelSecrets").collect();
      const activity = await ctx.db.query("activity").collect();
      return { channels, secrets, activity };
    });
    expect(state.channels).toHaveLength(1);
    expect(state.channels[0]).toMatchObject({
      botId,
      kind: "instagram",
      status: "connected",
      externalAccountId: IG_ACCOUNT_ID,
      displayName: "@maisonola",
    });
    expect(state.channels[0].error).toBeUndefined();
    expect(state.secrets).toHaveLength(1);
    expect(state.secrets[0]).toMatchObject({ workspaceId, ownerRef: state.channels[0]._id });
    expect(state.secrets[0].ciphertext).not.toContain("ig-live-token");
    expect(await decrypt(state.secrets[0], TEST_ENCRYPTION_KEY)).toBe("ig-live-token");
    expect(state.activity.some((a) => a.action === "channel.connected")).toBe(true);

    const second = await asUser(t, owner).action(api.channels.instagram.connect, {
      botId: botId as never,
      code: "login-code-2",
    });
    expect(second.displayName).toBe("@maisonola_lagos");
    const after = await t.run(async (ctx) => ({
      channels: await ctx.db.query("channels").collect(),
      secrets: await ctx.db.query("channelSecrets").collect(),
    }));
    expect(after.channels).toHaveLength(1);
    expect(after.channels[0]).toMatchObject({
      status: "connected",
      externalAccountId: "17841400000000001",
      displayName: "@maisonola_lagos",
    });
    expect(after.secrets).toHaveLength(1);
    expect(await decrypt(after.secrets[0], TEST_ENCRYPTION_KEY)).toBe("ig-live-token-2");
  });

  test("a failed connect stores a readable error and enforces editor access", async () => {
    const t = setup();
    stubInstagramConfig();
    const { owner, workspaceId, botId } = await seedPlainBot(t);
    mockMetaFetch({ error: { message: "Invalid verification code" } }, 400);

    const outsider = await createUser(t, "bob@example.com");
    await expect(
      asUser(t, outsider).action(api.channels.instagram.connect, {
        botId,
        code: "login-code",
      }),
    ).rejects.toThrow(/access/);
    const viewer = await createUser(t, "viewer@example.com");
    await addMember(t, workspaceId, viewer, "viewer");
    await expect(
      asUser(t, viewer).action(api.channels.instagram.connect, {
        botId,
        code: "login-code",
      }),
    ).rejects.toThrow(/permission/);

    await expect(
      asUser(t, owner).action(api.channels.instagram.connect, {
        botId,
        code: "login-code",
      }),
    ).rejects.toThrow(/Instagram could not connect: Invalid verification code/);
    const state = await t.run(async (ctx) => ({
      channels: await ctx.db.query("channels").collect(),
      secrets: await ctx.db.query("channelSecrets").collect(),
      events: await ctx.db.query("systemEvents").collect(),
    }));
    expect(state.channels).toHaveLength(1);
    expect(state.channels[0]).toMatchObject({ status: "error" });
    expect(state.channels[0].error).toContain("Invalid verification code");
    expect(state.secrets).toHaveLength(0);
    expect(state.events.some((e) => e.scope === "instagram.connect" && e.level === "warn")).toBe(true);
  });

  test("disconnect clears the token, flips status to disconnected, and stops webhook ingest", async () => {
    const t = setup();
    const { owner, workspaceId, botId, channelId } = await seedBot(t);
    await storeSecret(t, workspaceId, channelId, "ig-token-123");
    const viewer = await createUser(t, "viewer@example.com");
    await addMember(t, workspaceId, viewer, "viewer");
    await expect(
      asUser(t, viewer).mutation(api.channels.instagram.disconnect, { botId: botId as never }),
    ).rejects.toThrow(/permission/);

    const result = await asUser(t, owner).mutation(api.channels.instagram.disconnect, {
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

    const ingest = await t.mutation(internal.channels.instagramInternal.ingestMessage, {
      accountId: IG_ACCOUNT_ID,
      messageId: "ig.after-disconnect",
      from: "igsid-123",
      text: "Hello?",
    });
    expect(ingest.status).toBe("no_channel");
  });
});
