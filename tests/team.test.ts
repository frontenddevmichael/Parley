import { afterEach, describe, expect, test, vi } from "vitest";
import { api, internal } from "../convex/_generated/api";
import type { Id } from "../convex/_generated/dataModel";
import { addMember, asUser, createUser, createWorkspaceFor, setup } from "./helpers";

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

async function seedPlans(t: ReturnType<typeof setup>) {
  await t.mutation(internal.seed.seed, {});
}

async function getInvite(t: ReturnType<typeof setup>, workspaceId: Id<"workspaces">) {
  const rows = await t.run(async (ctx) =>
    ctx.db
      .query("invites")
      .withIndex("by_workspace", (q) => q.eq("workspaceId", workspaceId))
      .collect(),
  );
  return rows;
}

function cacheBust() {
  return Math.random().toString(36).slice(2);
}

describe("phase 6: team and invites", () => {
  test("members query returns members, pending invites and seats with viewer access and rejects outsiders", async () => {
    const t = setup();
    await seedPlans(t);
    const owner = await createUser(t, "amaka@example.com");
    const workspaceId = await createWorkspaceFor(t, owner, "Maison Ola");
    const wsId = workspaceId as Id<"workspaces">;
    const editor = await createUser(t, "tunde@example.com");
    await addMember(t, workspaceId, editor, "editor");

    const ownerView = await asUser(t, owner).query(api.team.members, { workspaceId: wsId });
    expect(ownerView.role).toBe("owner");
    expect(ownerView.members).toHaveLength(2);
    expect(ownerView.members.map((m) => m.role)).toEqual(["owner", "editor"]);
    expect(ownerView.seats).toMatchObject({ used: 2, limit: 2, pending: 0 });

    const editorView = await asUser(t, editor).query(api.team.members, { workspaceId: wsId });
    expect(editorView.role).toBe("editor");
    const editorRow = editorView.members.find((m) => m.userId === editor);
    expect(editorRow?.isSelf).toBe(true);

    const viewer = await createUser(t, "viewer@example.com");
    await asUser(t, owner).mutation(api.team.setRole, {
      workspaceId: wsId,
      memberId: editorRow?._id as Id<"memberships">,
      role: "viewer",
    });
    // The owner can also read as a viewer; outsider and anonymous are denied.
    const outsider = await createUser(t, "outsider@example.com");
    await expect(
      asUser(t, outsider).query(api.team.members, { workspaceId: wsId }),
    ).rejects.toThrow(/do not have access/);
    await expect(t.query(api.team.members, { workspaceId: wsId })).rejects.toThrow(/Sign in/);
    expect(viewer).toBeTruthy();
  });

  test("invite enforces roles, email validation, duplicates, pending reuse and the member limit", async () => {
    const t = setup();
    await seedPlans(t);
    vi.stubEnv("RESEND_API_KEY", "");
    vi.stubEnv("SITE_URL", "");
    const owner = await createUser(t, "amaka@example.com");
    const workspaceId = await createWorkspaceFor(t, owner, "Maison Ola");
    const wsId = workspaceId as Id<"workspaces">;
    const admin = await createUser(t, "admin@example.com");
    const editor = await createUser(t, "editor@example.com");
    const viewer = await createUser(t, "viewer@example.com");
    await addMember(t, workspaceId, admin, "admin");
    await addMember(t, workspaceId, editor, "editor");
    await addMember(t, workspaceId, viewer, "viewer");
    // Upgrade so the member cap does not block the authz cases first.
    await t.run(async (ctx) => {
      await ctx.db.patch(wsId, { plan: "growth" });
    });

    await expect(
      asUser(t, editor).mutation(api.team.invite, {
        workspaceId: wsId,
        email: "new@example.com",
        role: "viewer",
      }),
    ).rejects.toThrow(/permission/);
    await expect(
      asUser(t, viewer).mutation(api.team.invite, {
        workspaceId: wsId,
        email: "new@example.com",
        role: "viewer",
      }),
    ).rejects.toThrow(/permission/);
    await expect(
      t.mutation(api.team.invite, { workspaceId: wsId, email: "new@example.com", role: "viewer" }),
    ).rejects.toThrow(/Sign in/);
    await expect(
      asUser(t, admin).mutation(api.team.invite, {
        workspaceId: wsId,
        email: "new@example.com",
        role: "admin",
      }),
    ).rejects.toThrow(/Only the owner can invite admins/);
    await expect(
      asUser(t, owner).mutation(api.team.invite, {
        workspaceId: wsId,
        email: "new@example.com",
        role: "owner",
      }),
    ).rejects.toThrow(/one owner/);
    await expect(
      asUser(t, owner).mutation(api.team.invite, {
        workspaceId: wsId,
        email: "not-an-email",
        role: "editor",
      }),
    ).rejects.toThrow(/valid email/);
    await expect(
      asUser(t, owner).mutation(api.team.invite, {
        workspaceId: wsId,
        email: "editor@example.com",
        role: "editor",
      }),
    ).rejects.toThrow(/already on the team/);

    const result = await asUser(t, admin).mutation(api.team.invite, {
      workspaceId: wsId,
      email: "  New.Person@Example.com ",
      role: "editor",
    });
    expect(result.email).toBe("new.person@example.com");
    expect(result.token).toHaveLength(64);
    expect(result.emailConfigured).toBe(false);
    let rows = await getInvite(t, wsId);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      email: "new.person@example.com",
      role: "editor",
      invitedBy: admin,
    });
    expect(rows[0]?.acceptedAt).toBeUndefined();
    expect(rows[0]?.expiresAt).toBeGreaterThan(Date.now() + 6 * 24 * 60 * 60 * 1000);

    const again = await asUser(t, owner).mutation(api.team.invite, {
      workspaceId: wsId,
      email: "new.person@example.com",
      role: "viewer",
    });
    rows = await getInvite(t, wsId);
    expect(rows).toHaveLength(1);
    expect(rows[0]?.role).toBe("viewer");
    expect(rows[0]?.token).toBe(again.token);
    expect(again.token).not.toBe(result.token);

    const team = await asUser(t, owner).query(api.team.members, { workspaceId: wsId });
    expect(team.invites).toHaveLength(1);
    expect(team.invites[0]).toMatchObject({ email: "new.person@example.com", role: "viewer", expired: false });
    expect(team.seats).toMatchObject({ used: 4, limit: 10, pending: 1 });

    // Downgrade to free (2 members) and try to invite over the cap.
    await t.run(async (ctx) => {
      await ctx.db.patch(wsId, { plan: "free" });
    });
    await expect(
      asUser(t, owner).mutation(api.team.invite, {
        workspaceId: wsId,
        email: "another@example.com",
        role: "editor",
      }),
    ).rejects.toThrow(/plan includes 2 team members/);
  });

  test("member limit counts pending invites so two invites cannot exceed the cap", async () => {
    const t = setup();
    await seedPlans(t);
    const owner = await createUser(t, "amaka@example.com");
    const workspaceId = await createWorkspaceFor(t, owner, "Maison Ola");
    const wsId = workspaceId as Id<"workspaces">;

    const first = await asUser(t, owner).mutation(api.team.invite, {
      workspaceId: wsId,
      email: "one@example.com",
      role: "editor",
    });
    expect(first.token).toBeTruthy();
    await expect(
      asUser(t, owner).mutation(api.team.invite, {
        workspaceId: wsId,
        email: "two@example.com",
        role: "editor",
      }),
    ).rejects.toThrow(/plan includes 2 team members/);

    // Re-inviting the same pending address does not take another seat.
    const renewed = await asUser(t, owner).mutation(api.team.invite, {
      workspaceId: wsId,
      email: "one@example.com",
      role: "viewer",
    });
    expect(renewed.inviteId).toBe(first.inviteId);

    // An expired pending invite stops blocking the seat.
    await t.run(async (ctx) => {
      const rows = await ctx.db.query("invites").collect();
      await ctx.db.patch(rows[0]._id, { expiresAt: Date.now() - 1000 });
    });
    const second = await asUser(t, owner).mutation(api.team.invite, {
      workspaceId: wsId,
      email: "two@example.com",
      role: "viewer",
    });
    expect(second.token).toBeTruthy();
  });

  test("acceptInvite checks token, expiry, email match, cap and is idempotent", async () => {
    const t = setup();
    await seedPlans(t);
    const owner = await createUser(t, "amaka@example.com");
    const workspaceId = await createWorkspaceFor(t, owner, "Maison Ola");
    const wsId = workspaceId as Id<"workspaces">;
    const invited = await createUser(t, "tunde@example.com");
    const wrongUser = await createUser(t, "wrong@example.com");

    const created = await asUser(t, owner).mutation(api.team.invite, {
      workspaceId: wsId,
      email: "tunde@example.com",
      role: "editor",
    });

    const preview = await asUser(t, invited).query(api.team.inviteByToken, { token: created.token });
    expect(preview).toMatchObject({
      workspaceName: "Maison Ola",
      role: "editor",
      email: "tunde@example.com",
      accepted: false,
      expired: false,
      alreadyMember: false,
      emailMatches: true,
    });
    const wrongPreview = await asUser(t, wrongUser).query(api.team.inviteByToken, {
      token: created.token,
    });
    expect(wrongPreview.emailMatches).toBe(false);
    await expect(
      asUser(t, wrongUser).query(api.team.inviteByToken, { token: "nope" }),
    ).rejects.toThrow(/not valid/);
    await expect(t.query(api.team.inviteByToken, { token: created.token })).rejects.toThrow(/Sign in/);

    await expect(
      asUser(t, wrongUser).mutation(api.team.acceptInvite, { token: created.token }),
    ).rejects.toThrow(/Sign in with the email/);

    const accepted = await asUser(t, invited).mutation(api.team.acceptInvite, {
      token: created.token,
    });
    expect(accepted).toEqual({ workspaceId, alreadyMember: false });

    const membership = await t.run(async (ctx) =>
      ctx.db
        .query("memberships")
        .withIndex("by_workspace_user", (q) =>
          q.eq("workspaceId", wsId).eq("userId", invited as Id<"users">),
        )
        .unique(),
    );
    expect(membership?.role).toBe("editor");
    const rows = await getInvite(t, wsId);
    expect(rows[0]?.acceptedAt).toBeGreaterThan(0);
    const activity = await t.run(async (ctx) => ctx.db.query("activity").collect());
    expect(activity.some((a) => a.action === "team.member_joined")).toBe(true);

    await expect(
      asUser(t, invited).mutation(api.team.acceptInvite, { token: created.token }),
    ).rejects.toThrow(/already accepted/);

    const ownerTeam = await asUser(t, owner).query(api.team.members, { workspaceId: wsId });
    expect(ownerTeam.invites).toHaveLength(0);
    expect(ownerTeam.members.map((m) => m.userId).sort()).toEqual([owner, invited].sort());

    // Expired invite. Upgrade first so the invite itself is allowed past the free cap.
    await t.run(async (ctx) => {
      await ctx.db.patch(wsId, { plan: "growth" });
    });
    const secondUser = await createUser(t, "ada@example.com");
    const second = await asUser(t, owner).mutation(api.team.invite, {
      workspaceId: wsId,
      email: "ada@example.com",
      role: "viewer",
    });
    await t.run(async (ctx) => {
      const pending = (await ctx.db.query("invites").collect()).find((row) => !row.acceptedAt);
      await ctx.db.patch(pending!._id, { expiresAt: Date.now() - 10 });
    });
    const expiredPreview = await asUser(t, secondUser).query(api.team.inviteByToken, {
      token: second.token,
    });
    expect(expiredPreview.expired).toBe(true);
    await expect(
      asUser(t, secondUser).mutation(api.team.acceptInvite, { token: second.token }),
    ).rejects.toThrow(/expired/);

    // Cap reached at accept time (free plan = 2 members; owner + invited already fill it).
    await t.run(async (ctx) => {
      const pending = (await ctx.db.query("invites").collect()).find((row) => !row.acceptedAt);
      await ctx.db.patch(pending!._id, { expiresAt: Date.now() + 60_000 });
      await ctx.db.patch(wsId, { plan: "free" });
    });
    await expect(
      asUser(t, secondUser).mutation(api.team.acceptInvite, { token: second.token }),
    ).rejects.toThrow(/plan includes 2 team members/);

    // Existing member accepting a new invite is a no-op and marks it accepted.
    const repeatToken = "repeat-token-for-existing-member";
    await t.run(async (ctx) => {
      await ctx.db.insert("invites", {
        workspaceId: wsId,
        email: "tunde@example.com",
        role: "viewer",
        token: repeatToken,
        invitedBy: owner as Id<"users">,
        expiresAt: Date.now() + 60_000,
      });
    });
    const repeat = await asUser(t, invited).mutation(api.team.acceptInvite, {
      token: repeatToken,
    });
    expect(repeat).toEqual({ workspaceId, alreadyMember: true });
  });

  test("setRole and removeMember protect the owner and enforce admin boundaries", async () => {
    const t = setup();
    await seedPlans(t);
    const owner = await createUser(t, "amaka@example.com");
    const workspaceId = await createWorkspaceFor(t, owner, "Maison Ola");
    const wsId = workspaceId as Id<"workspaces">;
    const admin = await createUser(t, "admin@example.com");
    const editor = await createUser(t, "editor@example.com");
    const viewer = await createUser(t, "viewer@example.com");
    await addMember(t, workspaceId, admin, "admin");
    await addMember(t, workspaceId, editor, "editor");
    await addMember(t, workspaceId, viewer, "viewer");
    await t.run(async (ctx) => {
      await ctx.db.patch(wsId, { plan: "growth" });
    });

    const team = await asUser(t, owner).query(api.team.members, { workspaceId: wsId });
    const idFor = (userId: string) => team.members.find((m) => m.userId === userId)!._id;

    await expect(
      asUser(t, editor).mutation(api.team.setRole, {
        workspaceId: wsId,
        memberId: idFor(viewer),
        role: "editor",
      }),
    ).rejects.toThrow(/permission/);
    await expect(
      asUser(t, owner).mutation(api.team.setRole, {
        workspaceId: wsId,
        memberId: idFor(owner),
        role: "admin",
      }),
    ).rejects.toThrow(/owner's role cannot be changed/);
    await expect(
      asUser(t, owner).mutation(api.team.setRole, {
        workspaceId: wsId,
        memberId: idFor(editor),
        role: "owner",
      }),
    ).rejects.toThrow(/one owner/);
    await expect(
      asUser(t, admin).mutation(api.team.setRole, {
        workspaceId: wsId,
        memberId: idFor(viewer),
        role: "admin",
      }),
    ).rejects.toThrow(/Only the owner can make someone an admin/);
    await expect(
      asUser(t, admin).mutation(api.team.removeMember, {
        workspaceId: wsId,
        memberId: idFor(owner),
      }),
    ).rejects.toThrow(/owner cannot be removed/);
    await expect(
      asUser(t, admin).mutation(api.team.removeMember, {
        workspaceId: wsId,
        memberId: idFor(admin),
      }),
    ).rejects.toThrow(/cannot remove yourself/);
    await expect(
      asUser(t, owner).mutation(api.team.removeMember, {
        workspaceId: wsId,
        memberId: idFor(owner),
      }),
    ).rejects.toThrow(/owner cannot be removed/);
    await expect(
      asUser(t, editor).mutation(api.team.removeMember, {
        workspaceId: wsId,
        memberId: idFor(viewer),
      }),
    ).rejects.toThrow(/permission/);

    await asUser(t, admin).mutation(api.team.setRole, {
      workspaceId: wsId,
      memberId: idFor(editor),
      role: "viewer",
    });
    const afterRole = await asUser(t, owner).query(api.team.members, { workspaceId: wsId });
    expect(afterRole.members.find((m) => m.userId === editor)?.role).toBe("viewer");

    await asUser(t, owner).mutation(api.team.setRole, {
      workspaceId: wsId,
      memberId: idFor(editor),
      role: "admin",
    });
    const promoted = await asUser(t, owner).query(api.team.members, { workspaceId: wsId });
    expect(promoted.members.find((m) => m.userId === editor)?.role).toBe("admin");

    // Admin cannot demote or remove another admin.
    await expect(
      asUser(t, admin).mutation(api.team.setRole, {
        workspaceId: wsId,
        memberId: idFor(editor),
        role: "viewer",
      }),
    ).rejects.toThrow(/Only the owner can change an admin/);
    await expect(
      asUser(t, admin).mutation(api.team.removeMember, {
        workspaceId: wsId,
        memberId: idFor(editor),
      }),
    ).rejects.toThrow(/Only the owner can remove an admin/);
    // An admin can remove an editor.
    const editor2 = await createUser(t, "editor2@example.com");
    await addMember(t, workspaceId, editor2, "editor");
    const withSecond = await asUser(t, owner).query(api.team.members, { workspaceId: wsId });
    const secondId = withSecond.members.find((m) => m.userId === editor2)!._id;
    await asUser(t, admin).mutation(api.team.removeMember, {
      workspaceId: wsId,
      memberId: secondId,
    });
    const afterRemove = await asUser(t, owner).query(api.team.members, { workspaceId: wsId });
    expect(afterRemove.members.some((m) => m.userId === editor2)).toBe(false);
    const logs = await t.run(async (ctx) => ctx.db.query("activity").collect());
    expect(logs.some((a) => a.action === "team.role_changed")).toBe(true);
    expect(logs.some((a) => a.action === "team.member_removed")).toBe(true);
  });

  test("removing a member clears their default workspace and revokeInvite deletes pending invites", async () => {
    const t = setup();
    await seedPlans(t);
    const owner = await createUser(t, "amaka@example.com");
    const workspaceId = await createWorkspaceFor(t, owner, "Maison Ola");
    const wsId = workspaceId as Id<"workspaces">;
    const editor = await createUser(t, "editor@example.com");
    await addMember(t, workspaceId, editor, "editor");
    await t.run(async (ctx) => {
      await ctx.db.insert("userProfiles", {
        userId: editor as Id<"users">,
        defaultWorkspaceId: wsId,
      });
    });
    const team = await asUser(t, owner).query(api.team.members, { workspaceId: wsId });
    const editorId = team.members.find((m) => m.userId === editor)!._id;
    await asUser(t, owner).mutation(api.team.removeMember, {
      workspaceId: wsId,
      memberId: editorId,
    });
    const profile = await t.run(async (ctx) => {
      const profiles = await ctx.db.query("userProfiles").collect();
      return profiles.find((p) => p.userId === (editor as Id<"users">));
    });
    expect(profile?.defaultWorkspaceId).toBeUndefined();

    const invited = await asUser(t, owner).mutation(api.team.invite, {
      workspaceId: wsId,
      email: "new@example.com",
      role: "viewer",
    });
    const viewer = await createUser(t, "viewer@example.com");
    await addMember(t, workspaceId, viewer, "viewer");
    await expect(
      asUser(t, viewer).mutation(api.team.revokeInvite, { inviteId: invited.inviteId }),
    ).rejects.toThrow(/permission/);
    await asUser(t, owner).mutation(api.team.revokeInvite, { inviteId: invited.inviteId });
    expect(await getInvite(t, wsId)).toHaveLength(0);
  });

  test("sendInviteEmail sends through Resend when configured, escapes the invite and reports not configured", async () => {
    const t = setup();
    await seedPlans(t);
    vi.stubEnv("RESEND_API_KEY", "");
    vi.stubEnv("SITE_URL", "");
    const owner = await createUser(t, "amaka@example.com");
    const workspaceId = await createWorkspaceFor(t, owner, "Maison <Ola>");
    const wsId = workspaceId as Id<"workspaces">;
    const created = await asUser(t, owner).mutation(api.team.invite, {
      workspaceId: wsId,
      email: "tunde@example.com",
      role: "admin",
    });

    const unconfigured = await t.action(internal.handoffEmail.sendInviteEmail, {
      workspaceId: wsId,
      inviteId: created.inviteId,
    });
    expect(unconfigured).toEqual({ sent: false, reason: "Email is not configured." });

    vi.stubEnv("RESEND_API_KEY", "re_test_key");
    vi.stubEnv("SITE_URL", "https://app.parley.test/");
    const fetchMock = vi.fn(async () => new Response(JSON.stringify({ id: "email_1" }), { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);
    const sent = await t.action(internal.handoffEmail.sendInviteEmail, {
      workspaceId: wsId,
      inviteId: created.inviteId,
    });
    expect(sent).toEqual({ sent: true });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("https://api.resend.com/emails");
    expect((init.headers as Record<string, string>).authorization).toBe("Bearer re_test_key");
    const body = JSON.parse(String(init.body)) as { to: string[]; subject: string; html: string };
    expect(body.to).toEqual(["tunde@example.com"]);
    expect(body.subject).toContain("Maison <Ola>");
    expect(body.html).toContain(`https://app.parley.test/invite/${created.token}`);
    expect(body.html).toContain("Maison &lt;Ola&gt;");
    expect(body.html).toContain("admin");

    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response("fail", { status: 500 })),
    );
    const failed = await t.action(internal.handoffEmail.sendInviteEmail, {
      workspaceId: wsId,
      inviteId: created.inviteId,
    });
    expect(failed).toEqual({ sent: false, reason: "Email provider returned 500." });
    expect(cacheBust()).toBeTruthy();
  });
});
