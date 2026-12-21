import { v } from "convex/values";
import { mutation, query } from "./_generated/server";
import { requireMember } from "./lib/authz";
import { checkLimit } from "./lib/limits";

function generatePublicKey(): string {
  const bytes = new Uint8Array(16);
  crypto.getRandomValues(bytes);
  let out = "";
  for (const b of bytes) out += b.toString(16).padStart(2, "0");
  return `pk_${out}`;
}

function stringList(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return value
    .filter((item): item is string => typeof item === "string")
    .map((item) => item.trim())
    .filter(Boolean);
}

export const list = query({
  args: { workspaceId: v.id("workspaces") },
  handler: async (ctx, args) => {
    await requireMember(ctx, args.workspaceId, "viewer");
    const templates = await ctx.db.query("templates").collect();
    return templates.map((template) => ({
      key: template.key,
      name: template.name,
      description: template.description,
      starterQuestions: template.starterQuestions,
      defaultRules: template.defaultRules ?? null,
    }));
  },
});

export const apply = mutation({
  args: {
    workspaceId: v.id("workspaces"),
    templateKey: v.string(),
    name: v.optional(v.string()),
  },
  handler: async (ctx, args): Promise<{ botId: string; templateKey: string }> => {
    const { userId } = await requireMember(ctx, args.workspaceId, "editor");
    const template = await ctx.db
      .query("templates")
      .withIndex("by_key", (q) => q.eq("key", args.templateKey))
      .unique();
    if (!template) throw new Error("Unknown template.");
    const name = (args.name?.trim() || template.name).slice(0, 80);
    if (!name) throw new Error("Give the bot a name.");
    const botLimit = await checkLimit(ctx, args.workspaceId, "bots");
    if (!botLimit.allowed) {
      throw new Error(botLimit.message ?? "Your plan's bot limit is reached. Upgrade in Billing to add more.");
    }
    const defaults =
      template.defaultRules && typeof template.defaultRules === "object"
        ? (template.defaultRules as Record<string, unknown>)
        : {};
    const avoidTopics = stringList(defaults.avoidTopics);
    const escalateOn = stringList(defaults.escalateOn);
    const botId = await ctx.db.insert("bots", {
      workspaceId: args.workspaceId,
      name,
      publicKey: generatePublicKey(),
      status: "draft",
      templateKey: template.key,
      personality: {
        tone: "friendly",
        languages: ["en"],
        greeting: `Hi, welcome to ${name}. Ask me anything.`,
      },
      proactivity: "answer",
      rules: {
        avoidTopics,
        escalateOn,
        ...(typeof defaults.afterHoursMessage === "string" && defaults.afterHoursMessage.trim()
          ? { afterHoursMessage: defaults.afterHoursMessage.trim() }
          : {}),
      },
      widget: { accent: "#0E8F63", position: "right", allowedDomains: [] },
    });
    await ctx.db.insert("activity", {
      workspaceId: args.workspaceId,
      botId,
      actor: "owner",
      actorUserId: userId,
      action: "bot.created",
      targetType: "bot",
      targetId: botId,
      summary: `Created draft bot ${name} from the ${template.name} template`,
    });
    return { botId, templateKey: template.key };
  },
});
