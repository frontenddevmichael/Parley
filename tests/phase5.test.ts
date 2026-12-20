import { createHmac } from "node:crypto";
import { describe, expect, test } from "vitest";
import { internal } from "../convex/_generated/api";
import { parseInboundMessages, verifyChallenge, verifyMetaSignature } from "../convex/lib/whatsapp";
import { createUser, createWorkspaceFor, setup } from "./helpers";

function sign(body: string, secret: string): string {
  return `sha256=${createHmac("sha256", secret).update(body).digest("hex")}`;
}

async function seedBot(t: ReturnType<typeof setup>) {
  const owner = await createUser(t, "amaka@example.com");
  const workspaceId = await createWorkspaceFor(t, owner, "Maison Ola");
  const botId = await t.run(async (ctx) => {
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
    await ctx.db.insert("channels", {
      botId: id,
      kind: "whatsapp",
      status: "connected",
      externalAccountId: "1234567890",
      displayName: "Maison Ola WhatsApp",
    });
    return id;
  });
  return { owner, workspaceId, botId };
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
