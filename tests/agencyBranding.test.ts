import { describe, expect, test } from "vitest";
import { api, internal } from "../convex/_generated/api";
import type { Id } from "../convex/_generated/dataModel";
import { addMember, asUser, createUser, createWorkspaceFor, setup } from "./helpers";

async function seedPlans(t: ReturnType<typeof setup>) {
  await t.mutation(internal.seed.seed, {});
}

async function setPlan(t: ReturnType<typeof setup>, workspaceId: string, plan: string) {
  await t.run(async (ctx) => {
    await ctx.db.patch(workspaceId as Id<"workspaces">, { plan });
  });
}

async function makeLiveBot(t: ReturnType<typeof setup>, owner: string, workspaceId: string) {
  const botId = await asUser(t, owner).mutation(api.bots.create, {
    workspaceId: workspaceId as never,
    name: "Shop assistant",
  });
  await asUser(t, owner).mutation(api.facts.createManual, {
    botId: botId as never,
    statement: "Delivery within Lagos costs ₦2,500.",
    category: "delivery",
  });
  await asUser(t, owner).mutation(api.bots.updateWidget, {
    botId: botId as never,
    allowedDomains: ["shop.example"],
  });
  await asUser(t, owner).mutation(api.bots.setStatus, { botId: botId as never, status: "live" });
  const bot = await t.run(async (ctx) => ctx.db.get(botId as Id<"bots">));
  return { botId: botId as Id<"bots">, publicKey: (bot as { publicKey: string }).publicKey };
}

describe("phase 6: white-label branding and share links", () => {
  test("setBranding needs admin and a plan with whiteLabel; agency Growth unlocks client branding", async () => {
    const t = setup();
    await seedPlans(t);
    const owner = await createUser(t, "amaka@example.com");
    const workspaceId = await createWorkspaceFor(t, owner, "Maison Ola");

    // Free plan: plan gate refuses edits and logo uploads.
    const settings = await asUser(t, owner).query(api.agency.brandingSettings, {
      workspaceId: workspaceId as Id<"workspaces">,
    });
    expect(settings.whiteLabelAllowed).toBe(false);
    expect(settings.branding).toBeNull();
    await expect(
      asUser(t, owner).mutation(api.agency.setBranding, {
        workspaceId: workspaceId as Id<"workspaces">,
        name: "Ada Beauty",
      }),
    ).rejects.toThrow(/Growth plan/);
    await expect(
      asUser(t, owner).mutation(api.agency.generateBrandingLogoUploadUrl, {
        workspaceId: workspaceId as Id<"workspaces">,
      }),
    ).rejects.toThrow(/Growth plan/);

    await setPlan(t, workspaceId, "growth");
    const admin = await createUser(t, "admin@example.com");
    const editor = await createUser(t, "editor@example.com");
    const viewer = await createUser(t, "viewer@example.com");
    const outsider = await createUser(t, "nope@example.com");
    await addMember(t, workspaceId, admin, "admin");
    await addMember(t, workspaceId, editor, "editor");
    await addMember(t, workspaceId, viewer, "viewer");

    await expect(
      asUser(t, editor).mutation(api.agency.setBranding, {
        workspaceId: workspaceId as Id<"workspaces">,
        name: "Ada Beauty",
      }),
    ).rejects.toThrow(/permission/);
    await expect(
      asUser(t, viewer).mutation(api.agency.setBranding, {
        workspaceId: workspaceId as Id<"workspaces">,
        name: "Ada Beauty",
      }),
    ).rejects.toThrow(/permission/);
    await expect(
      asUser(t, outsider).mutation(api.agency.setBranding, {
        workspaceId: workspaceId as Id<"workspaces">,
        name: "Ada Beauty",
      }),
    ).rejects.toThrow(/access/);

    // Validation.
    await expect(
      asUser(t, admin).mutation(api.agency.setBranding, {
        workspaceId: workspaceId as Id<"workspaces">,
        name: "   ",
      }),
    ).rejects.toThrow(/name/);
    await expect(
      asUser(t, admin).mutation(api.agency.setBranding, {
        workspaceId: workspaceId as Id<"workspaces">,
        name: "Ada Beauty",
        accent: "red",
      }),
    ).rejects.toThrow(/hex color/);
    await expect(
      asUser(t, admin).mutation(api.agency.setBranding, {
        workspaceId: workspaceId as Id<"workspaces">,
        name: "Ada Beauty",
        customDomain: "not a domain",
      }),
    ).rejects.toThrow(/domain/);

    const uploadUrl = await asUser(t, admin).mutation(
      api.agency.generateBrandingLogoUploadUrl,
      { workspaceId: workspaceId as Id<"workspaces"> },
    );
    expect(typeof uploadUrl).toBe("string");

    const storageId = await t.run(async (ctx) =>
      ctx.storage.store(new Blob(["logo"], { type: "image/png" })),
    );
    const saved = await asUser(t, admin).mutation(api.agency.setBranding, {
      workspaceId: workspaceId as Id<"workspaces">,
      name: "  Ada Beauty  ",
      logoStorageId: storageId,
      accent: "#AbCdEf",
      customDomain: "https://Chat.AdaBeauty.com/path",
    });
    expect(saved.branding).toMatchObject({
      name: "Ada Beauty",
      accent: "#abcdef",
      customDomain: "chat.adabeauty.com",
      logoStorageId: storageId,
    });
    expect(saved.logoUrl).toBeTruthy();

    const after = await asUser(t, viewer).query(api.agency.brandingSettings, {
      workspaceId: workspaceId as Id<"workspaces">,
    });
    expect(after).toMatchObject({
      role: "viewer",
      whiteLabelAllowed: true,
      branding: {
        name: "Ada Beauty",
        accent: "#abcdef",
        customDomain: "chat.adabeauty.com",
      },
    });
    expect(after.branding?.logoUrl).toBeTruthy();

    const stored = await t.run(async (ctx) => {
      const workspace = await ctx.db.get(workspaceId as Id<"workspaces">);
      const activity = await ctx.db.query("activity").collect();
      return { workspace, activity };
    });
    expect(stored.workspace?.branding?.logoStorageId).toBe(storageId);
    expect(stored.activity.some((a) => a.action === "branding.updated")).toBe(true);

    // Removing the logo clears the storage id.
    const removed = await asUser(t, owner).mutation(api.agency.setBranding, {
      workspaceId: workspaceId as Id<"workspaces">,
      name: "Ada Beauty",
      removeLogo: true,
    });
    expect(removed.branding.logoStorageId).toBeUndefined();
    expect(removed.logoUrl).toBeNull();

    // A client workspace on Free inherits white-label from its Growth agency.
    const agencyId = await asUser(t, owner).mutation(api.workspaces.create, {
      name: "Bright Agency",
      kind: "agency",
    });
    await setPlan(t, agencyId, "growth");
    const client = await asUser(t, owner).mutation(api.agency.createClient, {
      agencyWorkspaceId: agencyId as Id<"workspaces">,
      name: "Tunde Foods",
    });
    const clientSettings = await asUser(t, owner).query(api.agency.brandingSettings, {
      workspaceId: client.workspaceId as Id<"workspaces">,
    });
    expect(clientSettings.whiteLabelAllowed).toBe(true);
    const clientBrand = await asUser(t, owner).mutation(api.agency.setBranding, {
      workspaceId: client.workspaceId as Id<"workspaces">,
      name: "Tunde Foods",
      accent: "#112233",
    });
    expect(clientBrand.branding.name).toBe("Tunde Foods");
  });

  test("widget config returns the workspace branding and null when there is none", async () => {
    const t = setup();
    await seedPlans(t);
    const owner = await createUser(t, "amaka@example.com");
    const workspaceId = await createWorkspaceFor(t, owner, "Maison Ola");
    await setPlan(t, workspaceId, "growth");
    const storageId = await t.run(async (ctx) =>
      ctx.storage.store(new Blob(["logo"], { type: "image/png" })),
    );
    await asUser(t, owner).mutation(api.agency.setBranding, {
      workspaceId: workspaceId as Id<"workspaces">,
      name: "Ada Beauty",
      accent: "#123456",
      logoStorageId: storageId,
    });
    const bot = await makeLiveBot(t, owner, workspaceId);
    const session = await t.mutation(internal.widgetInternal.createSession, {
      publicKey: bot.publicKey,
      origin: "https://shop.example",
    });
    const history = await t.query(api.widget.history, { token: session.token });
    expect(history?.config.botName).toBe("Shop assistant");
    expect(history?.config.branding).toMatchObject({
      name: "Ada Beauty",
      accent: "#123456",
      customDomain: null,
    });
    expect(history?.config.branding?.logoUrl).toBeTruthy();

    // A workspace without branding returns null so the widget keeps "Powered by Parley".
    const otherOwner = await createUser(t, "tunde@example.com");
    const otherWorkspace = await createWorkspaceFor(t, otherOwner, "Tunde Foods");
    const otherBot = await makeLiveBot(t, otherOwner, otherWorkspace);
    const otherSession = await t.mutation(internal.widgetInternal.createSession, {
      publicKey: otherBot.publicKey,
      origin: "https://shop.example",
    });
    const otherHistory = await t.query(api.widget.history, { token: otherSession.token });
    expect(otherHistory?.config.branding).toBeNull();
  });

  test("createShareLink makes unguessable tokens scoped to a workspace and bot with optional expiry", async () => {
    const t = setup();
    await seedPlans(t);
    const owner = await createUser(t, "amaka@example.com");
    const admin = await createUser(t, "admin@example.com");
    const editor = await createUser(t, "editor@example.com");
    const viewer = await createUser(t, "viewer@example.com");
    const outsider = await createUser(t, "nope@example.com");
    const workspaceId = await createWorkspaceFor(t, owner, "Maison Ola");
    const otherWorkspace = await createWorkspaceFor(t, outsider, "Other shop");
    await addMember(t, workspaceId, admin, "admin");
    await addMember(t, workspaceId, editor, "editor");
    await addMember(t, workspaceId, viewer, "viewer");
    const bot = await makeLiveBot(t, owner, workspaceId);
    const otherBot = await makeLiveBot(t, outsider, otherWorkspace);

    await expect(
      asUser(t, editor).mutation(api.agency.createShareLink, {
        workspaceId: workspaceId as Id<"workspaces">,
      }),
    ).rejects.toThrow(/permission/);
    await expect(
      asUser(t, viewer).mutation(api.agency.createShareLink, {
        workspaceId: workspaceId as Id<"workspaces">,
      }),
    ).rejects.toThrow(/permission/);
    await expect(
      asUser(t, outsider).mutation(api.agency.createShareLink, {
        workspaceId: workspaceId as Id<"workspaces">,
      }),
    ).rejects.toThrow(/access/);
    await expect(
      asUser(t, admin).mutation(api.agency.createShareLink, {
        workspaceId: workspaceId as Id<"workspaces">,
        botId: otherBot.botId,
      }),
    ).rejects.toThrow(/does not belong/);
    await expect(
      asUser(t, admin).mutation(api.agency.createShareLink, {
        workspaceId: workspaceId as Id<"workspaces">,
        expiresInDays: 0,
      }),
    ).rejects.toThrow(/1 and 365/);
    await expect(
      asUser(t, admin).mutation(api.agency.createShareLink, {
        workspaceId: workspaceId as Id<"workspaces">,
        expiresInDays: 365.5,
      }),
    ).rejects.toThrow(/1 and 365/);

    const before = Date.now();
    const first = await asUser(t, admin).mutation(api.agency.createShareLink, {
      workspaceId: workspaceId as Id<"workspaces">,
      expiresInDays: 30,
    });
    const second = await asUser(t, admin).mutation(api.agency.createShareLink, {
      workspaceId: workspaceId as Id<"workspaces">,
      botId: bot.botId,
    });
    expect(first.token).toMatch(/^[0-9a-f]{64}$/);
    expect(second.token).toMatch(/^[0-9a-f]{64}$/);
    expect(first.token).not.toBe(second.token);
    expect(first.botId).toBeNull();
    expect(second.botId).toBe(bot.botId);
    expect(first.expiresAt).toBeGreaterThanOrEqual(before + 30 * 24 * 60 * 60 * 1000 - 5000);
    expect(first.expiresAt).toBeLessThanOrEqual(Date.now() + 30 * 24 * 60 * 60 * 1000 + 5000);
    expect(second.expiresAt).toBeNull();

    const stored = await t.run(async (ctx) => {
      const rows = await ctx.db
        .query("shareLinks")
        .withIndex("by_token", (q) => q.eq("token", first.token))
        .unique();
      const activity = await ctx.db.query("activity").collect();
      return { rows, activity };
    });
    expect(stored.rows).toMatchObject({
      workspaceId,
      token: first.token,
      kind: "client_report",
    });
    expect(stored.rows?.expiresAt).toBe(first.expiresAt);
    expect(stored.activity.some((a) => a.action === "report.share_link_created")).toBe(true);
  });

  test("export data and deletion requests keep admin and owner boundaries", async () => {
    const t = setup();
    await seedPlans(t);
    const owner = await createUser(t, "amaka@example.com");
    const admin = await createUser(t, "admin@example.com");
    const viewer = await createUser(t, "viewer@example.com");
    const workspaceId = await createWorkspaceFor(t, owner, "Maison Ola");
    await addMember(t, workspaceId, admin, "admin");
    await addMember(t, workspaceId, viewer, "viewer");
    await makeLiveBot(t, owner, workspaceId);

    await expect(
      asUser(t, viewer).query(api.workspaces.exportData, {
        workspaceId: workspaceId as Id<"workspaces">,
      }),
    ).rejects.toThrow(/permission/);
    const exported = await asUser(t, admin).query(api.workspaces.exportData, {
      workspaceId: workspaceId as Id<"workspaces">,
    });
    expect(exported.workspace).toMatchObject({ name: "Maison Ola", plan: "free" });
    expect(exported.bots).toHaveLength(1);
    expect(exported.bots[0].facts.some((f) => f.statement.includes("Delivery within Lagos"))).toBe(
      true,
    );
    expect(exported.members).toHaveLength(3);
    expect(exported.exportedAt).toBeTruthy();

    await expect(
      asUser(t, admin).mutation(api.workspaces.requestDeletion, {
        workspaceId: workspaceId as Id<"workspaces">,
        confirmName: "Maison Ola",
      }),
    ).rejects.toThrow(/permission/);
    await expect(
      asUser(t, owner).mutation(api.workspaces.requestDeletion, {
        workspaceId: workspaceId as Id<"workspaces">,
        confirmName: "Wrong name",
      }),
    ).rejects.toThrow(/Type the workspace name/);
    const result = await asUser(t, owner).mutation(api.workspaces.requestDeletion, {
      workspaceId: workspaceId as Id<"workspaces">,
      confirmName: "maison ola",
    });
    expect(result.requested).toBe(true);
    const events = await t.run(async (ctx) =>
      ctx.db
        .query("systemEvents")
        .withIndex("by_scope", (q) => q.eq("scope", "workspace.deletion_requested"))
        .collect(),
    );
    expect(events.some((e) => e.workspaceId === workspaceId)).toBe(true);
  });
});
