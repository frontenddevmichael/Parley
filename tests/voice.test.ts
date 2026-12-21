import { afterEach, describe, expect, test, vi } from "vitest";
import { api, internal } from "../convex/_generated/api";
import { encrypt } from "../convex/lib/crypto";
import {
  MAX_AUDIO_BYTES,
  TranscribeNotConfiguredError,
  audioExtension,
  isAllowedAudioMime,
  normalizeAudioMime,
  transcribeAudio,
  transcriptionConfigured,
} from "../convex/lib/transcribe";
import { parseInboundMessages } from "../convex/lib/whatsapp";
import { addMember, asUser, createUser, createWorkspaceFor, setup } from "./helpers";

const TEST_ENCRYPTION_KEY = Buffer.from(new Uint8Array(32).fill(7)).toString("base64");

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

function geminiOk(text: string) {
  return new Response(
    JSON.stringify({ candidates: [{ content: { parts: [{ text }] } }] }),
    { status: 200, headers: { "content-type": "application/json" } },
  );
}

async function seedBot(t: ReturnType<typeof setup>) {
  const owner = await createUser(t, "amaka@example.com");
  const viewer = await createUser(t, "chi@example.com");
  const workspaceId = await createWorkspaceFor(t, owner, "Maison Ola");
  await addMember(t, workspaceId, viewer, "viewer");
  const seeded = await t.run(async (ctx) => {
    const botId = await ctx.db.insert("bots", {
      workspaceId: workspaceId as never,
      name: "Shop assistant",
      publicKey: "pk_test_voice",
      status: "live",
      personality: { tone: "friendly", languages: ["en"], greeting: "Hi!" },
      proactivity: "answer",
      rules: { avoidTopics: [], escalateOn: [] },
      widget: { accent: "#111111", position: "right", allowedDomains: ["shop.example"] },
    });
    const channelId = await ctx.db.insert("channels", {
      botId,
      kind: "whatsapp",
      status: "connected",
      externalAccountId: "1234567890",
      displayName: "Maison Ola WhatsApp",
    });
    const secret = await encrypt("wa-token", TEST_ENCRYPTION_KEY);
    await ctx.db.insert("channelSecrets", {
      workspaceId: workspaceId as never,
      ownerRef: channelId,
      ciphertext: secret.ciphertext,
      iv: secret.iv,
    });
    const conversationId = await ctx.db.insert("conversations", {
      botId,
      workspaceId: workspaceId as never,
      channel: "whatsapp",
      externalId: "2348012345678",
      visitor: { label: "Ada", phone: "2348012345678" },
      status: "owner",
      resolvedByBot: false,
      lastMessageAt: Date.now(),
      lastCustomerMessageAt: Date.now(),
      lastMessagePreview: "Hello",
      unreadForOwner: 0,
    });
    return { botId, channelId, conversationId };
  });
  return { owner, viewer, workspaceId, ...seeded };
}

function audioMessagePayload(mediaId = "media-123") {
  return {
    entry: [
      {
        changes: [
          {
            value: {
              metadata: { phone_number_id: "1234567890" },
              contacts: [{ wa_id: "2348012345678", profile: { name: "Ada" } }],
              messages: [
                {
                  id: "wamid.audio.1",
                  from: "2348012345678",
                  type: "audio",
                  audio: { id: mediaId, mime_type: "audio/ogg; codecs=opus", voice: true },
                },
              ],
            },
          },
        ],
      },
    ],
  };
}

describe("T7.2 transcription helper", () => {
  test("normalizes mime types and validates audio formats", () => {
    expect(normalizeAudioMime("audio/ogg; codecs=opus")).toBe("audio/ogg");
    expect(normalizeAudioMime("AUDIO/WEBM")).toBe("audio/webm");
    expect(isAllowedAudioMime("audio/webm;codecs=opus")).toBe(true);
    expect(isAllowedAudioMime("audio/mp4")).toBe(true);
    expect(isAllowedAudioMime("video/mp4")).toBe(false);
    expect(isAllowedAudioMime("application/pdf")).toBe(false);
    expect(isAllowedAudioMime("")).toBe(false);
    expect(audioExtension("audio/webm;codecs=opus")).toBe("webm");
    expect(audioExtension("audio/ogg")).toBe("ogg");
    expect(audioExtension("audio/mp4")).toBe("m4a");
  });

  test("reports missing configuration and never fakes a transcript", async () => {
    vi.stubEnv("TRANSCRIBE_API_KEY", "");
    expect(transcriptionConfigured()).toBe(false);
    await expect(transcribeAudio({ audio: new Blob(["abc"], { type: "audio/wav" }) })).rejects.toBeInstanceOf(
      TranscribeNotConfiguredError,
    );
  });

  test("calls the Gemini provider with audio bytes and returns the trimmed transcript", async () => {
    vi.stubEnv("TRANSCRIBE_API_KEY", "test-key");
    vi.stubEnv("TRANSCRIBE_MODEL", "gemini-test");
    const fetchMock = vi.fn(async () => geminiOk("  Delivery costs ₦2,500.  "));
    vi.stubGlobal("fetch", fetchMock);
    const text = await transcribeAudio({ audio: new Blob(["voice-bytes"], { type: "audio/ogg; codecs=opus" }) });
    expect(text).toBe("Delivery costs ₦2,500.");
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("https://generativelanguage.googleapis.com/v1beta/models/gemini-test:generateContent");
    expect((init.headers as Record<string, string>)["x-goog-api-key"]).toBe("test-key");
    const body = JSON.parse(String(init.body)) as {
      contents: Array<{ parts: Array<{ inline_data?: { mime_type: string; data: string } }> }>;
    };
    expect(body.contents[0].parts[0].inline_data?.mime_type).toBe("audio/ogg");
    expect(body.contents[0].parts[0].inline_data?.data).toBe(btoa("voice-bytes"));
  });

  test("surfaces provider errors and rejects oversized audio", async () => {
    vi.stubEnv("TRANSCRIBE_API_KEY", "test-key");
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response("bad model", { status: 400 })),
    );
    await expect(transcribeAudio({ audio: new Blob(["a"], { type: "audio/wav" }) })).rejects.toThrow(
      /Transcription provider error \(400\)/,
    );
    const big = new Blob([new Uint8Array(MAX_AUDIO_BYTES + 1)], { type: "audio/wav" });
    await expect(transcribeAudio({ audio: big })).rejects.toThrow(/too large/i);
  });
});

describe("T7.2 widget voice notes", () => {
  test("voice upload requires a live session and sendVoice validates the upload", async () => {
    const t = setup();
    const { botId, workspaceId } = await seedBot(t);
    void botId;
    void workspaceId;
    const { token } = await t.mutation(internal.widgetInternal.createSession, {
      publicKey: "pk_test_voice",
      origin: "https://shop.example",
    });
    expect(await t.mutation(api.widget.createVoiceUpload, { token: "ws_missing" })).toMatchObject({
      error: /expired/i,
    });
    const upload = await t.mutation(api.widget.createVoiceUpload, { token });
    expect(upload.uploadUrl).toBeTruthy();

    const textStorage = await t.run(async (ctx) =>
      ctx.storage.store(new Blob(["hello"], { type: "text/plain" })),
    );
    expect(await t.action(api.widget.sendVoice, { token, storageId: textStorage })).toMatchObject({
      ok: false,
      error: /not a supported voice recording/i,
    });
    const emptyStorage = await t.run(async (ctx) =>
      ctx.storage.store(new Blob([], { type: "audio/ogg" })),
    );
    expect(await t.action(api.widget.sendVoice, { token, storageId: emptyStorage })).toMatchObject({
      ok: false,
      error: /empty/i,
    });
    expect(
      await t.action(api.widget.sendVoice, { token, storageId: textStorage, durationMs: 999_999 }),
    ).toMatchObject({ ok: false, error: /under 120 seconds/i });
    expect(
      await t.action(api.widget.sendVoice, { token, storageId: textStorage, durationMs: 0 }),
    ).toMatchObject({ ok: false, error: /not valid/i });
    expect(await t.action(api.widget.sendVoice, { token: "ws_missing", storageId: textStorage })).toMatchObject({
      ok: false,
      error: /expired/i,
    });
  });

  test("voice note without transcription is stored, escalates, records unanswered, and exposes playback", async () => {
    vi.stubEnv("TRANSCRIBE_API_KEY", "");
    const t = setup();
    const { botId, owner } = await seedBot(t);
    const { token, conversationId } = await t.mutation(internal.widgetInternal.createSession, {
      publicKey: "pk_test_voice",
      origin: "https://shop.example",
    });
    const storageId = await t.run(async (ctx) =>
      ctx.storage.store(new Blob(["ogg-bytes"], { type: "audio/ogg" })),
    );
    const result = await t.action(api.widget.sendVoice, { token, storageId, durationMs: 1200 });
    expect(result).toMatchObject({ ok: true, decision: "escalated", transcript: null });
    const history = await t.query(api.widget.history, { token });
    expect(history?.conversation.status).toBe("handoff");
    const customer = history?.messages.find((m) => m.role === "customer");
    expect(customer?.content).toBe("[Customer sent a voice note]");
    expect(customer?.audioUrl).toBeTruthy();
    const unanswered = await asUser(t, owner).query(api.unanswered.list, { botId: botId as never });
    expect(unanswered[0]?.question).toBe("[Customer sent a voice note]");
    const notifications = await t.run(async (ctx) => ctx.db.query("notifications").collect());
    expect(notifications.some((n) => n.type === "handoff" && n.href === `/app/inbox/${conversationId}`)).toBe(true);
  });

  test("voice note with transcription stores the transcript and answers from it", async () => {
    vi.stubEnv("TRANSCRIBE_API_KEY", "test-key");
    vi.stubEnv("TRANSCRIBE_MODEL", "gemini-test");
    vi.stubEnv("OPENROUTER_API_KEY", "");
    vi.stubEnv("ANTHROPIC_API_KEY", "");
    const t = setup();
    await seedBot(t);
    const { token } = await t.mutation(internal.widgetInternal.createSession, {
      publicKey: "pk_test_voice",
      origin: "https://shop.example",
    });
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => geminiOk("Do you deliver to Abuja?")),
    );
    const storageId = await t.run(async (ctx) =>
      ctx.storage.store(new Blob(["ogg-bytes"], { type: "audio/ogg" })),
    );
    const result = await t.action(api.widget.sendVoice, { token, storageId });
    expect(result).toMatchObject({ ok: true, transcript: "Do you deliver to Abuja?" });
    const history = await t.query(api.widget.history, { token });
    const customer = history?.messages.find((m) => m.role === "customer");
    expect(customer?.content).toBe("Do you deliver to Abuja?");
    expect(customer?.audioUrl).toBeTruthy();
  });
});

describe("T7.2 WhatsApp voice notes", () => {
  test("webhook parser keeps the audio media id and mime type", () => {
    const parsed = parseInboundMessages(audioMessagePayload());
    expect(parsed).toHaveLength(1);
    expect(parsed[0]).toMatchObject({
      messageId: "wamid.audio.1",
      audio: { id: "media-123", mimeType: "audio/ogg; codecs=opus" },
    });
  });

  test("inbound audio is downloaded, stored, transcribed, and saved with its transcript", async () => {
    vi.stubEnv("ENCRYPTION_KEY", TEST_ENCRYPTION_KEY);
    vi.stubEnv("TRANSCRIBE_API_KEY", "test-key");
    vi.stubEnv("TRANSCRIBE_MODEL", "gemini-test");
    const t = setup();
    const { botId, owner, workspaceId } = await seedBot(t);
    await t.run(async (ctx) => {
      const conversation = await ctx.db
        .query("conversations")
        .withIndex("by_bot_external", (q) =>
          q.eq("botId", botId as never).eq("channel", "whatsapp").eq("externalId", "2348012345678"),
        )
        .first();
      await ctx.db.patch(conversation!._id, { status: "open" });
    });
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes("/media-123")) {
        return new Response(JSON.stringify({ url: "https://media.example/file.ogg", mime_type: "audio/ogg" }), {
          status: 200,
          headers: { "content-type": "application/json" },
        });
      }
      if (url === "https://media.example/file.ogg") {
        return new Response(new Uint8Array([1, 2, 3]), {
          status: 200,
          headers: { "content-type": "audio/ogg" },
        });
      }
      return geminiOk("Delivery costs ₦2,500 within Lagos.");
    });
    vi.stubGlobal("fetch", fetchMock);
    await t.action(internal.channels.whatsappInternal.ingestAudioMessage, {
      phoneNumberId: "1234567890",
      messageId: "wamid.audio.2",
      from: "2348012345678",
      audio: { id: "media-123", mimeType: "audio/ogg; codecs=opus" },
    });
    const messages = await t.run(async (ctx) => ctx.db.query("messages").collect());
    expect(messages).toHaveLength(1);
    expect(messages[0]).toMatchObject({
      role: "customer",
      content: "Delivery costs ₦2,500 within Lagos.",
    });
    expect(messages[0].audioStorageId).toBeTruthy();
    const conversation = await t.run(async (ctx) => ctx.db.get(messages[0].conversationId));
    expect(conversation?.status).toBe("open");
    expect(conversation?.workspaceId).toBe(workspaceId);
    const unanswered = await asUser(t, owner).query(api.unanswered.list, {
      botId: botId as never,
    });
    expect(unanswered).toHaveLength(0);
    expect(fetchMock).toHaveBeenCalledTimes(3);
  });

  test("inbound audio without a transcription key stores audio and escalates with a notification", async () => {
    vi.stubEnv("ENCRYPTION_KEY", TEST_ENCRYPTION_KEY);
    vi.stubEnv("TRANSCRIBE_API_KEY", "");
    const t = setup();
    const { botId, owner, channelId } = await seedBot(t);
    void channelId;
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL) => {
        const url = String(input);
        if (url.includes("/media-999")) {
          return new Response(JSON.stringify({ url: "https://media.example/voice.ogg" }), { status: 200 });
        }
        return new Response(new Uint8Array([9, 8, 7]), {
          status: 200,
          headers: { "content-type": "audio/ogg" },
        });
      }),
    );
    await t.run(async (ctx) => {
      const conversation = await ctx.db
        .query("conversations")
        .withIndex("by_bot_external", (q) =>
          q.eq("botId", botId as never).eq("channel", "whatsapp").eq("externalId", "2348012345678"),
        )
        .first();
      await ctx.db.patch(conversation!._id, { status: "open" });
    });
    await t.action(internal.channels.whatsappInternal.ingestAudioMessage, {
      phoneNumberId: "1234567890",
      messageId: "wamid.audio.3",
      from: "2348012345678",
      audio: { id: "media-999", mimeType: "audio/ogg" },
    });
    const messages = await t.run(async (ctx) => ctx.db.query("messages").order("asc").collect());
    expect(messages).toHaveLength(2);
    expect(messages[0]).toMatchObject({ role: "customer", content: "[Customer sent a voice note]" });
    expect(messages[0].audioStorageId).toBeTruthy();
    expect(messages[1].role).toBe("bot");
    expect(messages[1].content).toMatch(/check with the team/i);
    const conversation = await t.run(async (ctx) => ctx.db.get(messages[0].conversationId));
    expect(conversation?.status).toBe("handoff");
    const unanswered = await asUser(t, owner).query(api.unanswered.list, { botId: botId as never });
    expect(unanswered[0]?.question).toBe("[Customer sent a voice note]");
    const notifications = await t.run(async (ctx) => ctx.db.query("notifications").collect());
    expect(notifications.some((n) => n.type === "handoff")).toBe(true);
  });

  test("owner can send a WhatsApp voice note as media inside the service window", async () => {
    vi.stubEnv("ENCRYPTION_KEY", TEST_ENCRYPTION_KEY);
    const t = setup();
    const { owner, viewer, conversationId } = await seedBot(t);
    await expect(
      asUser(t, viewer).mutation(api.channels.whatsapp.createVoiceUpload, {
        conversationId: conversationId as never,
      }),
    ).rejects.toThrow();
    const upload = await asUser(t, owner).mutation(api.channels.whatsapp.createVoiceUpload, {
      conversationId: conversationId as never,
    });
    expect(upload.uploadUrl).toBeTruthy();
    const storageId = await t.run(async (ctx) =>
      ctx.storage.store(new Blob(["ogg-voice"], { type: "audio/ogg" })),
    );
    const calls: string[] = [];
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL) => {
        const url = String(input);
        calls.push(url);
        if (url.endsWith("/media")) {
          return new Response(JSON.stringify({ id: "media-upload-1" }), { status: 200 });
        }
        return new Response(JSON.stringify({ messages: [{ id: "wamid.out.1" }] }), { status: 200 });
      }),
    );
    const result = await asUser(t, owner).action(api.channels.whatsapp.sendVoiceNote, {
      conversationId: conversationId as never,
      storageId,
      durationMs: 2400,
    });
    expect(result.channelMessageId).toBe("wamid.out.1");
    expect(calls[0]).toContain("/1234567890/media");
    expect(calls[1]).toContain("/1234567890/messages");
    const row = await t.run(async (ctx) => ctx.db.get(result.messageId as never));
    expect(row).toMatchObject({ role: "owner", content: "[Voice note]", audioStorageId: storageId });
  });
});

describe("T7.2 interview voice answers", () => {
  test("voice upload checks editor access and answerVoice transcribes into the existing answer flow", async () => {
    vi.stubEnv("TRANSCRIBE_API_KEY", "test-key");
    vi.stubEnv("TRANSCRIBE_MODEL", "gemini-test");
    vi.stubEnv("OPENROUTER_API_KEY", "or-test");
    vi.stubEnv("EXTRACT_MODEL", "extract-test");
    const t = setup();
    const { owner, viewer, botId } = await seedBot(t);
    await expect(
      asUser(t, viewer).mutation(api.interview.createVoiceUpload, { botId: botId as never }),
    ).rejects.toThrow();
    const upload = await asUser(t, owner).mutation(api.interview.createVoiceUpload, {
      botId: botId as never,
    });
    expect(upload.uploadUrl).toBeTruthy();
    const storageId = await t.run(async (ctx) =>
      ctx.storage.store(new Blob(["wav-answer"], { type: "audio/wav" })),
    );
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL) => {
        const url = String(input);
        if (url.includes("generateContent")) return geminiOk("We are open Monday to Saturday, 9am to 6pm.");
        return new Response(
          JSON.stringify({
            choices: [
              {
                message: {
                  content: JSON.stringify({
                    extracted: [
                      {
                        category: "hours",
                        statement: "The business is open Monday to Saturday from 9am to 6pm.",
                      },
                    ],
                    next: null,
                  }),
                },
              },
            ],
          }),
          { status: 200, headers: { "content-type": "application/json" } },
        );
      }),
    );
    const result = await asUser(t, owner).action(api.interview.answerVoice, {
      botId: botId as never,
      storageId,
      durationMs: 3000,
    });
    expect(result.extracted).toHaveLength(1);
    const facts = await t.run(async (ctx) => ctx.db.query("facts").collect());
    expect(facts).toHaveLength(1);
    expect(facts[0]).toMatchObject({
      status: "confirmed",
      origin: "interview",
      category: "hours",
      statement: "The business is open Monday to Saturday from 9am to 6pm.",
    });
    const thread = await asUser(t, owner).query(api.interview.thread, { botId: botId as never });
    const ownerMessage = thread.messages.find((m) => m.role === "owner");
    expect(ownerMessage?.content).toBe("We are open Monday to Saturday, 9am to 6pm.");
    expect(ownerMessage?.audioUrl).toBeTruthy();
  });

  test("answerVoice reports not configured when no transcription key exists", async () => {
    vi.stubEnv("TRANSCRIBE_API_KEY", "");
    const t = setup();
    const { owner, botId } = await seedBot(t);
    const storageId = await t.run(async (ctx) =>
      ctx.storage.store(new Blob(["wav-answer"], { type: "audio/wav" })),
    );
    await expect(
      asUser(t, owner).action(api.interview.answerVoice, { botId: botId as never, storageId }),
    ).rejects.toBeInstanceOf(TranscribeNotConfiguredError);
  });
});
