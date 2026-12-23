import { defineSchema, defineTable } from "convex/server";
import { v } from "convex/values";

const role = v.union(v.literal("owner"), v.literal("admin"), v.literal("editor"), v.literal("viewer"));
export const channelKind = v.union(
  v.literal("widget"),
  v.literal("whatsapp"),
  v.literal("instagram"),
  v.literal("sandbox"),
);
export const factCategory = v.union(
  v.literal("pricing"),
  v.literal("products"),
  v.literal("delivery"),
  v.literal("payments"),
  v.literal("returns"),
  v.literal("hours"),
  v.literal("location"),
  v.literal("contact"),
  v.literal("policies"),
  v.literal("other"),
);

export default defineSchema({
  // App users. Clerk is the only sign-in provider; clerkId links the Clerk identity.
  users: defineTable({
    name: v.optional(v.string()),
    image: v.optional(v.string()),
    email: v.optional(v.string()),
    emailVerificationTime: v.optional(v.number()),
    phone: v.optional(v.string()),
    phoneVerificationTime: v.optional(v.number()),
    isAnonymous: v.optional(v.boolean()),
    clerkId: v.optional(v.string()),
  })
    .index("email", ["email"])
    .index("phone", ["phone"])
    .index("by_clerk_id", ["clerkId"]),

  userProfiles: defineTable({
    userId: v.id("users"),
    defaultWorkspaceId: v.optional(v.id("workspaces")),
    theme: v.optional(v.union(v.literal("system"), v.literal("light"), v.literal("dark"))),
    whatsappNumber: v.optional(v.string()),
    notify: v.optional(v.object({ email: v.boolean(), whatsapp: v.boolean(), inApp: v.boolean() })),
  }).index("by_user", ["userId"]),

  workspaces: defineTable({
    name: v.string(),
    kind: v.union(v.literal("business"), v.literal("agency")),
    plan: v.string(),
    agencyId: v.optional(v.id("workspaces")),
    avgOrderValueKobo: v.optional(v.number()),
    timezone: v.string(),
    branding: v.optional(
      v.object({
        name: v.string(),
        logoStorageId: v.optional(v.id("_storage")),
        accent: v.optional(v.string()),
        customDomain: v.optional(v.string()),
      }),
    ),
    setup: v.object({
      sourcesAdded: v.boolean(),
      reviewed: v.boolean(),
      tested: v.boolean(),
      installed: v.boolean(),
    }),
  }).index("by_agency", ["agencyId"]),

  memberships: defineTable({
    workspaceId: v.id("workspaces"),
    userId: v.id("users"),
    role,
  })
    .index("by_user", ["userId"])
    .index("by_workspace", ["workspaceId"])
    .index("by_workspace_user", ["workspaceId", "userId"]),

  invites: defineTable({
    workspaceId: v.id("workspaces"),
    email: v.string(),
    role,
    token: v.string(),
    invitedBy: v.id("users"),
    expiresAt: v.number(),
    acceptedAt: v.optional(v.number()),
  })
    .index("by_token", ["token"])
    .index("by_workspace", ["workspaceId"]),

  bots: defineTable({
    workspaceId: v.id("workspaces"),
    name: v.string(),
    publicKey: v.string(),
    status: v.union(v.literal("draft"), v.literal("live"), v.literal("paused")),
    templateKey: v.optional(v.string()),
    personality: v.object({
      tone: v.union(v.literal("friendly"), v.literal("professional"), v.literal("playful"), v.literal("concise")),
      languages: v.array(v.string()),
      greeting: v.string(),
      signoff: v.optional(v.string()),
    }),
    proactivity: v.union(v.literal("answer"), v.literal("suggest"), v.literal("sell")),
    rules: v.object({
      avoidTopics: v.array(v.string()),
      escalateOn: v.array(v.string()),
      businessHours: v.optional(v.array(v.object({ day: v.number(), open: v.string(), close: v.string() }))),
      afterHoursMessage: v.optional(v.string()),
    }),
    widget: v.object({
      accent: v.string(),
      logoStorageId: v.optional(v.id("_storage")),
      position: v.union(v.literal("right"), v.literal("left")),
      allowedDomains: v.array(v.string()),
      showSources: v.optional(v.boolean()),
      lastSeenAt: v.optional(v.number()),
      lastSeenDomain: v.optional(v.string()),
    }),
  })
    .index("by_workspace", ["workspaceId"])
    .index("by_publicKey", ["publicKey"]),

  sources: defineTable({
    botId: v.id("bots"),
    workspaceId: v.id("workspaces"),
    kind: v.union(
      v.literal("url"),
      v.literal("file"),
      v.literal("image"),
      v.literal("text"),
      v.literal("interview"),
      v.literal("learned"),
    ),
    group: v.union(v.literal("website"), v.literal("documents"), v.literal("interview"), v.literal("learned")),
    title: v.string(),
    url: v.optional(v.string()),
    storageId: v.optional(v.id("_storage")),
    mime: v.optional(v.string()),
    rawText: v.optional(v.string()),
    status: v.union(v.literal("queued"), v.literal("processing"), v.literal("ready"), v.literal("failed")),
    error: v.optional(v.string()),
    progress: v.optional(v.object({ done: v.number(), total: v.number() })),
    pageCount: v.optional(v.number()),
    factCount: v.optional(v.number()),
    lastSyncedAt: v.optional(v.number()),
    recrawlEveryDays: v.optional(v.number()),
    nextSyncAt: v.optional(v.number()),
    contentHash: v.optional(v.string()),
  })
    .index("by_bot", ["botId"])
    .index("by_bot_group", ["botId", "group"])
    .index("by_nextSync", ["nextSyncAt"]),

  facts: defineTable({
    botId: v.id("bots"),
    workspaceId: v.id("workspaces"),
    sourceId: v.optional(v.id("sources")),
    category: factCategory,
    statement: v.string(),
    origin: v.union(
      v.literal("crawl"),
      v.literal("document"),
      v.literal("image"),
      v.literal("interview"),
      v.literal("learned"),
      v.literal("manual"),
    ),
    status: v.union(
      v.literal("pending"),
      v.literal("confirmed"),
      v.literal("rejected"),
      v.literal("conflict"),
      v.literal("stale"),
    ),
    confidence: v.optional(v.number()),
    evidence: v.optional(v.string()),
    embedding: v.optional(v.array(v.float64())),
    confirmedBy: v.optional(v.id("users")),
    confirmedAt: v.optional(v.number()),
    supersedes: v.optional(v.id("facts")),
  })
    .index("by_bot_status", ["botId", "status"])
    .index("by_bot", ["botId"])
    .index("by_source", ["sourceId"])
    .index("by_bot_category", ["botId", "category"])
    .vectorIndex("by_embedding", {
      vectorField: "embedding",
      dimensions: 1536,
      filterFields: ["botId", "status"],
    })
    .searchIndex("search_statement", {
      searchField: "statement",
      filterFields: ["botId", "status"],
    }),

  conflicts: defineTable({
    botId: v.id("bots"),
    factAId: v.id("facts"),
    factBId: v.id("facts"),
    status: v.union(v.literal("open"), v.literal("resolved")),
    resolvedFactId: v.optional(v.id("facts")),
  })
    .index("by_bot_status", ["botId", "status"])
    .index("by_bot", ["botId"]),

  interviewMessages: defineTable({
    botId: v.id("bots"),
    role: v.union(v.literal("parley"), v.literal("owner")),
    content: v.string(),
    audioStorageId: v.optional(v.id("_storage")),
    chips: v.optional(v.array(v.string())),
    category: v.optional(factCategory),
  }).index("by_bot", ["botId"]),

  conversations: defineTable({
    botId: v.id("bots"),
    workspaceId: v.id("workspaces"),
    channel: channelKind,
    externalId: v.optional(v.string()),
    visitor: v.object({
      name: v.optional(v.string()),
      phone: v.optional(v.string()),
      email: v.optional(v.string()),
      label: v.string(),
    }),
    status: v.union(v.literal("open"), v.literal("handoff"), v.literal("owner"), v.literal("resolved")),
    resolvedByBot: v.boolean(),
    persona: v.optional(v.string()),
    language: v.optional(v.string()),
    intent: v.optional(v.string()),
    lastMessageAt: v.number(),
    lastCustomerMessageAt: v.optional(v.number()),
    lastMessagePreview: v.string(),
    unreadForOwner: v.number(),
  })
    .index("by_bot_lastMessage", ["botId", "lastMessageAt"])
    .index("by_workspace_lastMessage", ["workspaceId", "lastMessageAt"])
    .index("by_workspace_status", ["workspaceId", "status", "lastMessageAt"])
    .index("by_bot_external", ["botId", "channel", "externalId"]),

  messages: defineTable({
    conversationId: v.id("conversations"),
    botId: v.id("bots"),
    role: v.union(v.literal("customer"), v.literal("bot"), v.literal("owner"), v.literal("system")),
    content: v.string(),
    streaming: v.optional(v.boolean()),
    factIds: v.optional(v.array(v.id("facts"))),
    meta: v.optional(
      v.object({
        decision: v.optional(v.union(v.literal("answered"), v.literal("escalated"))),
        topScore: v.optional(v.number()),
        latencyMs: v.optional(v.number()),
        model: v.optional(v.string()),
        inputTokens: v.optional(v.number()),
        outputTokens: v.optional(v.number()),
        intent: v.optional(v.string()),
        persona: v.optional(v.string()),
        language: v.optional(v.string()),
      }),
    ),
    audioStorageId: v.optional(v.id("_storage")),
    channelMessageId: v.optional(v.string()),
  })
    .index("by_conversation", ["conversationId"])
    .index("by_channelMessage", ["channelMessageId"]),

  widgetSessions: defineTable({
    botId: v.id("bots"),
    token: v.string(),
    conversationId: v.id("conversations"),
    origin: v.string(),
    expiresAt: v.number(),
  })
    .index("by_token", ["token"])
    .index("by_bot", ["botId"]),

  unansweredQuestions: defineTable({
    botId: v.id("bots"),
    workspaceId: v.id("workspaces"),
    conversationId: v.id("conversations"),
    question: v.string(),
    embedding: v.optional(v.array(v.float64())),
    status: v.union(v.literal("open"), v.literal("answered"), v.literal("dismissed")),
    count: v.number(),
    answerFactId: v.optional(v.id("facts")),
    answeredBy: v.optional(v.id("users")),
  })
    .index("by_bot_status", ["botId", "status"])
    .index("by_bot", ["botId"])
    .index("by_workspace_status", ["workspaceId", "status"])
    .vectorIndex("by_embedding", {
      vectorField: "embedding",
      dimensions: 1536,
      filterFields: ["botId", "status"],
    }),

  sandboxCases: defineTable({
    botId: v.id("bots"),
    question: v.string(),
    expectContains: v.optional(v.array(v.string())),
    expectEscalation: v.optional(v.boolean()),
    lastResult: v.optional(v.object({ passed: v.boolean(), answer: v.string(), ranAt: v.number() })),
  }).index("by_bot", ["botId"]),

  leads: defineTable({
    botId: v.id("bots"),
    workspaceId: v.id("workspaces"),
    conversationId: v.id("conversations"),
    name: v.optional(v.string()),
    phone: v.optional(v.string()),
    email: v.optional(v.string()),
    note: v.optional(v.string()),
    syncedToSheetAt: v.optional(v.number()),
  })
    .index("by_workspace", ["workspaceId"])
    .index("by_bot", ["botId"]),

  products: defineTable({
    botId: v.id("bots"),
    workspaceId: v.id("workspaces"),
    name: v.string(),
    description: v.optional(v.string()),
    priceKobo: v.number(),
    available: v.boolean(),
    imageStorageId: v.optional(v.id("_storage")),
    factId: v.optional(v.id("facts")),
  }).index("by_bot", ["botId"]),

  paymentLinks: defineTable({
    botId: v.id("bots"),
    workspaceId: v.id("workspaces"),
    conversationId: v.id("conversations"),
    productId: v.optional(v.id("products")),
    amountKobo: v.number(),
    reference: v.string(),
    url: v.string(),
    status: v.union(v.literal("pending"), v.literal("paid"), v.literal("failed"), v.literal("expired")),
    paidAt: v.optional(v.number()),
    })
    .index("by_reference", ["reference"])
    .index("by_workspace", ["workspaceId"])
    .index("by_bot", ["botId"]),

  channels: defineTable({
    botId: v.id("bots"),
    kind: v.union(v.literal("whatsapp"), v.literal("instagram")),
    status: v.union(v.literal("connected"), v.literal("pending"), v.literal("error"), v.literal("disconnected")),
    externalAccountId: v.string(),
    displayName: v.optional(v.string()),
    error: v.optional(v.string()),
  })
    .index("by_bot", ["botId"])
    .index("by_external", ["kind", "externalAccountId"]),

  channelSecrets: defineTable({
    workspaceId: v.id("workspaces"),
    ownerRef: v.string(),
    ciphertext: v.string(),
    iv: v.string(),
  }).index("by_owner", ["workspaceId", "ownerRef"]),

  insightsDaily: defineTable({
    botId: v.id("bots"),
    day: v.string(),
    conversations: v.number(),
    resolvedByBot: v.number(),
    handoffs: v.number(),
    unanswered: v.number(),
    estRecoveredKobo: v.number(),
    estMissedKobo: v.number(),
  }).index("by_bot_day", ["botId", "day"]),

  topQuestions: defineTable({
    botId: v.id("bots"),
    weekStart: v.string(),
    question: v.string(),
    count: v.number(),
    answered: v.boolean(),
  }).index("by_bot_week", ["botId", "weekStart"]),

  digests: defineTable({
    workspaceId: v.id("workspaces"),
    botId: v.id("bots"),
    weekStart: v.string(),
    summary: v.string(),
    stats: v.any(),
    sentAt: v.optional(v.number()),
  })
    .index("by_workspace_week", ["workspaceId", "weekStart"])
    .index("by_bot", ["botId"]),

  activity: defineTable({
    workspaceId: v.id("workspaces"),
    botId: v.optional(v.id("bots")),
    actor: v.union(v.literal("owner"), v.literal("parley"), v.literal("system")),
    actorUserId: v.optional(v.id("users")),
    action: v.string(),
    targetType: v.string(),
    targetId: v.string(),
    summary: v.string(),
    before: v.optional(v.any()),
    after: v.optional(v.any()),
  })
    .index("by_workspace", ["workspaceId"])
    .index("by_bot", ["botId"]),

  notifications: defineTable({
    userId: v.id("users"),
    workspaceId: v.id("workspaces"),
    type: v.union(
      v.literal("handoff"),
      v.literal("unanswered"),
      v.literal("conflict"),
      v.literal("stale"),
      v.literal("quota"),
      v.literal("digest"),
      v.literal("channel"),
    ),
    title: v.string(),
    body: v.string(),
    href: v.string(),
    readAt: v.optional(v.number()),
  }).index("by_user_read", ["userId", "readAt"]),

  assistantThreads: defineTable({
    workspaceId: v.id("workspaces"),
    userId: v.id("users"),
    title: v.string(),
    updatedAt: v.number(),
  }).index("by_workspace_user", ["workspaceId", "userId"]),

  assistantMessages: defineTable({
    workspaceId: v.id("workspaces"),
    userId: v.id("users"),
    threadId: v.optional(v.id("assistantThreads")),
    role: v.union(v.literal("user"), v.literal("assistant")),
    content: v.string(),
    pendingAction: v.optional(
      v.object({
        tool: v.string(),
        args: v.any(),
        summary: v.string(),
        state: v.union(v.literal("proposed"), v.literal("applied"), v.literal("dismissed")),
      }),
    ),
  })
    .index("by_workspace_user", ["workspaceId", "userId"])
    .index("by_thread", ["threadId"]),

  usage: defineTable({
    workspaceId: v.id("workspaces"),
    period: v.string(),
    conversations: v.number(),
    pagesCrawled: v.number(),
    tokensIn: v.number(),
    tokensOut: v.number(),
  }).index("by_workspace_period", ["workspaceId", "period"]),

  plans: defineTable({
    key: v.string(),
    name: v.string(),
    priceKobo: v.number(),
    paystackPlanCode: v.optional(v.string()),
    limits: v.object({
      conversations: v.number(),
      pages: v.number(),
      bots: v.number(),
      members: v.number(),
      whiteLabel: v.boolean(),
    }),
  }).index("by_key", ["key"]),

  subscriptions: defineTable({
    workspaceId: v.id("workspaces"),
    planKey: v.string(),
    paystackCustomerCode: v.optional(v.string()),
    paystackSubscriptionCode: v.optional(v.string()),
    status: v.union(v.literal("active"), v.literal("past_due"), v.literal("cancelled"), v.literal("free")),
    renewsAt: v.optional(v.number()),
  })
    .index("by_workspace", ["workspaceId"])
    .index("by_paystack_subscription", ["paystackSubscriptionCode"])
    .index("by_paystack_customer", ["paystackCustomerCode"]),

  templates: defineTable({
    key: v.string(),
    name: v.string(),
    description: v.string(),
    starterQuestions: v.array(v.object({ category: factCategory, question: v.string() })),
    defaultRules: v.optional(v.any()),
  }).index("by_key", ["key"]),

  shareLinks: defineTable({
    workspaceId: v.id("workspaces"),
    botId: v.optional(v.id("bots")),
    token: v.string(),
    kind: v.literal("client_report"),
    expiresAt: v.optional(v.number()),
  })
    .index("by_token", ["token"])
    .index("by_bot", ["botId"]),

  systemEvents: defineTable({
    level: v.union(v.literal("info"), v.literal("warn"), v.literal("error")),
    scope: v.string(),
    workspaceId: v.optional(v.id("workspaces")),
    message: v.string(),
    data: v.optional(v.any()),
  }).index("by_scope", ["scope"]),
});
