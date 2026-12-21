import { describe, expect, test } from "vitest";
import { api, internal } from "../convex/_generated/api";
import { addMember, asUser, bootstrapProfile, createUser, setup } from "./helpers";

async function seed() {
  const t = setup();
  const userId = await createUser(t, "ama@example.com");
  await bootstrapProfile(t, userId);
  const current = await asUser(t, userId).query(api.workspaces.current, {});
  const workspaceId = current!.workspace._id as never;
  return { t, userId, workspaceId, as: asUser(t, userId) };
}

describe("Ask Parley threads", () => {
  test("a new chat starts empty and keeps older messages out of view", async () => {
    const { t, userId, workspaceId, as } = await seed();
    const first = await as.mutation(api.assistant.newThread, { workspaceId });
    await t.mutation(internal.assistantInternal.saveMessage, {
      workspaceId,
      userId: userId as never,
      threadId: first,
      role: "user",
      content: "hello",
    });
    const second = await as.mutation(api.assistant.newThread, { workspaceId });

    expect(await as.query(api.assistant.thread, { workspaceId, threadId: second })).toHaveLength(0);
    const firstThread = await as.query(api.assistant.thread, { workspaceId, threadId: first });
    expect(firstThread.map((m) => m.content)).toEqual(["hello"]);
  });

  test("history lists the user's chats newest first", async () => {
    const { as, workspaceId } = await seed();
    const older = await as.mutation(api.assistant.newThread, { workspaceId });
    await new Promise((resolve) => setTimeout(resolve, 5));
    const newer = await as.mutation(api.assistant.newThread, { workspaceId });

    const list = await as.query(api.assistant.threads, { workspaceId });
    expect(list.map((item) => item._id)).toEqual([newer, older]);
  });

  test("ensureThread titles a new chat from the first message and reuses it", async () => {
    const { t, userId, workspaceId, as } = await seed();
    const threadId = await t.mutation(internal.assistantInternal.ensureThread, {
      workspaceId,
      userId: userId as never,
      firstMessage: "Why did sales drop?",
    });
    expect((await as.query(api.assistant.threads, { workspaceId }))[0]).toMatchObject({
      _id: threadId,
      title: "Why did sales drop?",
    });

    const again = await t.mutation(internal.assistantInternal.ensureThread, {
      workspaceId,
      userId: userId as never,
      firstMessage: "second question",
    });
    expect(again).toBe(threadId);
  });

  test("without a thread id the newest chat is shown", async () => {
    const { t, userId, workspaceId, as } = await seed();
    const older = await as.mutation(api.assistant.newThread, { workspaceId });
    await t.mutation(internal.assistantInternal.saveMessage, {
      workspaceId,
      userId: userId as never,
      threadId: older,
      role: "user",
      content: "old message",
    });
    const newer = await as.mutation(api.assistant.newThread, { workspaceId });
    await t.mutation(internal.assistantInternal.saveMessage, {
      workspaceId,
      userId: userId as never,
      threadId: newer,
      role: "user",
      content: "new message",
    });

    const shown = await as.query(api.assistant.thread, { workspaceId });
    expect(shown.map((m) => m.content)).toEqual(["new message"]);
  });

  test("another user cannot read a chat", async () => {
    const { t, workspaceId, as } = await seed();
    const threadId = await as.mutation(api.assistant.newThread, { workspaceId });
    const stranger = await createUser(t, "stranger@example.com");

    await expect(
      asUser(t, stranger).query(api.assistant.thread, { workspaceId, threadId }),
    ).rejects.toThrow();
  });

  test("viewers cannot upload voice notes", async () => {
    const { t, workspaceId } = await seed();
    const viewer = await createUser(t, "viewer@example.com");
    await addMember(t, workspaceId, viewer, "viewer");

    await expect(
      asUser(t, viewer).mutation(api.assistant.generateVoiceUpload, { workspaceId }),
    ).rejects.toThrow();
  });
});
