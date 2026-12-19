# 03. Convex schema and function inventory

Deploy this entire schema in Phase 0. Adjust field details only if needed, and record changes in `DECISIONS.md`.

## 1. `convex/schema.ts`
```ts
import { defineSchema, defineTable } from "convex/server";
import { v } from "convex/values";
import { authTables } from "@convex-dev/auth/server";

const role = v.union(v.literal("owner"), v.literal("admin"), v.literal("editor"), v.literal("viewer"));
const channelKind = v.union(v.literal("widget"), v.literal("whatsapp"), v.literal("instagram"), v.literal("sandbox"));
const factCategory = v.union(
  v.literal("pricing"), v.literal("products"), v.literal("delivery"), v.literal("payments"),
  v.literal("returns"), v.literal("hours"), v.literal("location"), v.literal("contact"),
  v.literal("policies"), v.literal("other"),
);

export default defineSchema({
  ...authTables, // users, sessions, accounts, etc. Do not override.

  userProfiles: defineTable({
    userId: v.id("users"),
    defaultWorkspaceId: v.optional(v.id("workspaces")),
    theme: v.optional(v.union(v.literal("system"), v.literal("light"), v.literal("dark"))),
    whatsappNumber: v.optional(v.string()),      // owner alerts
    notify: v.optional(v.object({ email: v.boolean(), whatsapp: v.boolean(), inApp: v.boolean() })),
  }).index("by_user", ["userId"]),

  workspaces: defineTable({
    name: v.string(),
    kind: v.union(v.literal("business"), v.literal("agency")),
    plan: v.string(),                              // key into plans
    agencyId: v.optional(v.id("workspaces")),      // set when this is a client of an agency
    avgOrderValueKobo: v.optional(v.number()),     // for revenue estimates
    timezone: v.string(),                          // default "Africa/Lagos"
    branding: v.optional(v.object({                // agency white-label
      name: v.string(), logoStorageId: v.optional(v.id("_storage")),
      accent: v.optional(v.string()), customDomain: v.optional(v.string()),
    })),
    setup: v.object({ sourcesAdded: v.boolean(), reviewed: v.boolean(), tested: v.boolean(), installed: v.boolean() }),
  }).index("by_agency", ["agencyId"]),

  memberships: defineTable({
    workspaceId: v.id("workspaces"), userId: v.id("users"), role,
  }).index("by_user", ["userId"]).index("by_workspace", ["workspaceId"])
    .index("by_workspace_user", ["workspaceId", "userId"]),

  invites: defineTable({
    workspaceId: v.id("workspaces"), email: v.string(), role, token: v.string(),
    invitedBy: v.id("users"), expiresAt: v.number(), acceptedAt: v.optional(v.number()),
  }).index("by_token", ["token"]).index("by_workspace", ["workspaceId"]),

  bots: defineTable({
    workspaceId: v.id("workspaces"),
    name: v.string(),
    publicKey: v.string(),
    status: v.union(v.literal("draft"), v.literal("live"), v.literal("paused")),
    templateKey: v.optional(v.string()),
    personality: v.object({
      tone: v.union(v.literal("friendly"), v.literal("professional"), v.literal("playful"), v.literal("concise")),
      languages: v.array(v.string()),              // e.g. ["en","pcm","yo","ha","ig"]
      greeting: v.string(), signoff: v.optional(v.string()),
    }),
    proactivity: v.union(v.literal("answer"), v.literal("suggest"), v.literal("sell")),
    rules: v.object({
      avoidTopics: v.array(v.string()),
      escalateOn: v.array(v.string()),             // keywords or intents, e.g. "refund","complaint"
      businessHours: v.optional(v.array(v.object({ day: v.number(), open: v.string(), close: v.string() }))),
      afterHoursMessage: v.optional(v.string()),
    }),
    widget: v.object({
      accent: v.string(), logoStorageId: v.optional(v.id("_storage")),
      position: v.union(v.literal("right"), v.literal("left")),
      allowedDomains: v.array(v.string()),
      lastSeenAt: v.optional(v.number()), lastSeenDomain: v.optional(v.string()),
    }),
  }).index("by_workspace", ["workspaceId"]).index("by_publicKey", ["publicKey"]),

  sources: defineTable({
    botId: v.id("bots"), workspaceId: v.id("workspaces"),
    kind: v.union(v.literal("url"), v.literal("file"), v.literal("image"), v.literal("text"), v.literal("interview"), v.literal("learned")),
    group: v.union(v.literal("website"), v.literal("documents"), v.literal("interview"), v.literal("learned")),
    title: v.string(), url: v.optional(v.string()), storageId: v.optional(v.id("_storage")),
    mime: v.optional(v.string()), rawText: v.optional(v.string()),
    status: v.union(v.literal("queued"), v.literal("processing"), v.literal("ready"), v.literal("failed")),
    error: v.optional(v.string()),
    progress: v.optional(v.object({ done: v.number(), total: v.number() })),
    pageCount: v.optional(v.number()), factCount: v.optional(v.number()),
    lastSyncedAt: v.optional(v.number()), recrawlEveryDays: v.optional(v.number()), nextSyncAt: v.optional(v.number()),
    contentHash: v.optional(v.string()),
  }).index("by_bot", ["botId"]).index("by_bot_group", ["botId", "group"]).index("by_nextSync", ["nextSyncAt"]),

  facts: defineTable({
    botId: v.id("bots"), workspaceId: v.id("workspaces"), sourceId: v.optional(v.id("sources")),
    category: factCategory,
    statement: v.string(),                         // atomic, self-contained sentence
    origin: v.union(v.literal("crawl"), v.literal("document"), v.literal("image"), v.literal("interview"), v.literal("learned"), v.literal("manual")),
    status: v.union(v.literal("pending"), v.literal("confirmed"), v.literal("rejected"), v.literal("conflict"), v.literal("stale")),
    confidence: v.optional(v.number()),            // 0..1 from extraction
    evidence: v.optional(v.string()),              // short quote/context for the review card
    embedding: v.optional(v.array(v.float64())),
    confirmedBy: v.optional(v.id("users")), confirmedAt: v.optional(v.number()),
    supersedes: v.optional(v.id("facts")),
  }).index("by_bot_status", ["botId", "status"]).index("by_source", ["sourceId"])
    .index("by_bot_category", ["botId", "category"])
    .vectorIndex("by_embedding", { vectorField: "embedding", dimensions: 1536, filterFields: ["botId", "status"] })
    .searchIndex("search_statement", { searchField: "statement", filterFields: ["botId", "status"] }),

  conflicts: defineTable({
    botId: v.id("bots"), factAId: v.id("facts"), factBId: v.id("facts"),
    status: v.union(v.literal("open"), v.literal("resolved")),
    resolvedFactId: v.optional(v.id("facts")),
  }).index("by_bot_status", ["botId", "status"]),

  interviewMessages: defineTable({
    botId: v.id("bots"), role: v.union(v.literal("parley"), v.literal("owner")),
    content: v.string(), audioStorageId: v.optional(v.id("_storage")),
    chips: v.optional(v.array(v.string())), category: v.optional(factCategory),
  }).index("by_bot", ["botId"]),

  conversations: defineTable({
    botId: v.id("bots"), workspaceId: v.id("workspaces"), channel: channelKind,
    externalId: v.optional(v.string()),            // WhatsApp wa_id, IG user id
    visitor: v.object({ name: v.optional(v.string()), phone: v.optional(v.string()), email: v.optional(v.string()), label: v.string() }),
    status: v.union(v.literal("open"), v.literal("handoff"), v.literal("owner"), v.literal("resolved")),
    resolvedByBot: v.boolean(),
    persona: v.optional(v.string()), language: v.optional(v.string()),
    lastMessageAt: v.number(), lastMessagePreview: v.string(),
    unreadForOwner: v.number(),
  }).index("by_bot_lastMessage", ["botId", "lastMessageAt"])
    .index("by_workspace_status", ["workspaceId", "status", "lastMessageAt"])
    .index("by_bot_external", ["botId", "channel", "externalId"]),

  messages: defineTable({
    conversationId: v.id("conversations"), botId: v.id("bots"),
    role: v.union(v.literal("customer"), v.literal("bot"), v.literal("owner"), v.literal("system")),
    content: v.string(), streaming: v.optional(v.boolean()),
    factIds: v.optional(v.array(v.id("facts"))),
    meta: v.optional(v.object({
      decision: v.optional(v.union(v.literal("answered"), v.literal("escalated"))),
      topScore: v.optional(v.number()), latencyMs: v.optional(v.number()),
      model: v.optional(v.string()), inputTokens: v.optional(v.number()), outputTokens: v.optional(v.number()),
    })),
    audioStorageId: v.optional(v.id("_storage")), channelMessageId: v.optional(v.string()),
  }).index("by_conversation", ["conversationId"]).index("by_channelMessage", ["channelMessageId"]),

  widgetSessions: defineTable({
    botId: v.id("bots"), token: v.string(), conversationId: v.id("conversations"),
    origin: v.string(), expiresAt: v.number(),
  }).index("by_token", ["token"]),

  unansweredQuestions: defineTable({
    botId: v.id("bots"), workspaceId: v.id("workspaces"), conversationId: v.id("conversations"),
    question: v.string(), embedding: v.optional(v.array(v.float64())),
    status: v.union(v.literal("open"), v.literal("answered"), v.literal("dismissed")),
    count: v.number(),                              // duplicates merged by similarity
    answerFactId: v.optional(v.id("facts")), answeredBy: v.optional(v.id("users")),
  }).index("by_bot_status", ["botId", "status"]).index("by_workspace_status", ["workspaceId", "status"])
    .vectorIndex("by_embedding", { vectorField: "embedding", dimensions: 1536, filterFields: ["botId", "status"] }),

  sandboxCases: defineTable({
    botId: v.id("bots"), question: v.string(),
    expectContains: v.optional(v.array(v.string())), expectEscalation: v.optional(v.boolean()),
    lastResult: v.optional(v.object({ passed: v.boolean(), answer: v.string(), ranAt: v.number() })),
  }).index("by_bot", ["botId"]),

  leads: defineTable({
    botId: v.id("bots"), workspaceId: v.id("workspaces"), conversationId: v.id("conversations"),
    name: v.optional(v.string()), phone: v.optional(v.string()), email: v.optional(v.string()),
    note: v.optional(v.string()), syncedToSheetAt: v.optional(v.number()),
  }).index("by_workspace", ["workspaceId"]).index("by_bot", ["botId"]),

  products: defineTable({
    botId: v.id("bots"), workspaceId: v.id("workspaces"), name: v.string(), description: v.optional(v.string()),
    priceKobo: v.number(), available: v.boolean(), imageStorageId: v.optional(v.id("_storage")),
    factId: v.optional(v.id("facts")),              // mirrored as a confirmed fact
  }).index("by_bot", ["botId"]),

  paymentLinks: defineTable({
    botId: v.id("bots"), workspaceId: v.id("workspaces"), conversationId: v.id("conversations"),
    productId: v.optional(v.id("products")), amountKobo: v.number(), reference: v.string(), url: v.string(),
    status: v.union(v.literal("pending"), v.literal("paid"), v.literal("failed"), v.literal("expired")),
    paidAt: v.optional(v.number()),
  }).index("by_reference", ["reference"]).index("by_workspace", ["workspaceId"]),

  channels: defineTable({
    botId: v.id("bots"), kind: v.union(v.literal("whatsapp"), v.literal("instagram")),
    status: v.union(v.literal("connected"), v.literal("pending"), v.literal("error"), v.literal("disconnected")),
    externalAccountId: v.string(),                  // phone_number_id / IG account id
    displayName: v.optional(v.string()), error: v.optional(v.string()),
  }).index("by_bot", ["botId"]).index("by_external", ["kind", "externalAccountId"]),

  channelSecrets: defineTable({
    workspaceId: v.id("workspaces"), ownerRef: v.string(),   // channel id, "paystack", "sheets"
    ciphertext: v.string(), iv: v.string(),
  }).index("by_owner", ["workspaceId", "ownerRef"]),

  insightsDaily: defineTable({
    botId: v.id("bots"), day: v.string(),           // YYYY-MM-DD in workspace tz
    conversations: v.number(), resolvedByBot: v.number(), handoffs: v.number(), unanswered: v.number(),
    estRecoveredKobo: v.number(), estMissedKobo: v.number(),
  }).index("by_bot_day", ["botId", "day"]),

  topQuestions: defineTable({
    botId: v.id("bots"), weekStart: v.string(), question: v.string(), count: v.number(), answered: v.boolean(),
  }).index("by_bot_week", ["botId", "weekStart"]),

  digests: defineTable({
    workspaceId: v.id("workspaces"), botId: v.id("bots"), weekStart: v.string(),
    summary: v.string(), stats: v.any(), sentAt: v.optional(v.number()),
  }).index("by_workspace_week", ["workspaceId", "weekStart"]),

  activity: defineTable({                           // the Ledger
    workspaceId: v.id("workspaces"), botId: v.optional(v.id("bots")),
    actor: v.union(v.literal("owner"), v.literal("parley"), v.literal("system")), actorUserId: v.optional(v.id("users")),
    action: v.string(),                             // "fact.confirmed", "source.crawled", ...
    targetType: v.string(), targetId: v.string(), summary: v.string(),
    before: v.optional(v.any()), after: v.optional(v.any()),
  }).index("by_workspace", ["workspaceId"]).index("by_bot", ["botId"]),

  notifications: defineTable({
    userId: v.id("users"), workspaceId: v.id("workspaces"),
    type: v.union(v.literal("handoff"), v.literal("unanswered"), v.literal("conflict"), v.literal("stale"), v.literal("quota"), v.literal("digest"), v.literal("channel")),
    title: v.string(), body: v.string(), href: v.string(), readAt: v.optional(v.number()),
  }).index("by_user_read", ["userId", "readAt"]),

  assistantMessages: defineTable({                  // Ask Parley
    workspaceId: v.id("workspaces"), userId: v.id("users"),
    role: v.union(v.literal("user"), v.literal("assistant")), content: v.string(),
    pendingAction: v.optional(v.object({ tool: v.string(), args: v.any(), summary: v.string(), state: v.union(v.literal("proposed"), v.literal("applied"), v.literal("dismissed")) })),
  }).index("by_workspace_user", ["workspaceId", "userId"]),

  usage: defineTable({
    workspaceId: v.id("workspaces"), period: v.string(),    // YYYY-MM
    conversations: v.number(), pagesCrawled: v.number(), tokensIn: v.number(), tokensOut: v.number(),
  }).index("by_workspace_period", ["workspaceId", "period"]),

  plans: defineTable({                              // seeded config
    key: v.string(), name: v.string(), priceKobo: v.number(), paystackPlanCode: v.optional(v.string()),
    limits: v.object({ conversations: v.number(), pages: v.number(), bots: v.number(), members: v.number(), whiteLabel: v.boolean() }),
  }).index("by_key", ["key"]),

  subscriptions: defineTable({
    workspaceId: v.id("workspaces"), planKey: v.string(), paystackCustomerCode: v.optional(v.string()),
    paystackSubscriptionCode: v.optional(v.string()),
    status: v.union(v.literal("active"), v.literal("past_due"), v.literal("cancelled"), v.literal("free")),
    renewsAt: v.optional(v.number()),
  }).index("by_workspace", ["workspaceId"]),

  templates: defineTable({                          // seeded config
    key: v.string(), name: v.string(), description: v.string(),
    starterQuestions: v.array(v.object({ category: factCategory, question: v.string() })),
    defaultRules: v.optional(v.any()),
  }).index("by_key", ["key"]),

  shareLinks: defineTable({
    workspaceId: v.id("workspaces"), botId: v.optional(v.id("bots")), token: v.string(),
    kind: v.literal("client_report"), expiresAt: v.optional(v.number()),
  }).index("by_token", ["token"]),

  systemEvents: defineTable({
    level: v.union(v.literal("info"), v.literal("warn"), v.literal("error")),
    scope: v.string(), workspaceId: v.optional(v.id("workspaces")), message: v.string(), data: v.optional(v.any()),
  }).index("by_scope", ["scope"]),
});
```

## 2. Function inventory
Legend: **q** query, **m** mutation, **a** action, **i** internal. All public functions call an authz helper first.

| Module | Functions |
|---|---|
| `workspaces` | q `current`, q `listMine`, m `create`, m `update`, m `completeSetupStep`, m `inviteMember`, m `acceptInvite`, m `setRole`, m `removeMember` |
| `bots` | q `list`, q `get`, m `create` (generates `publicKey`), m `updatePersonality`, m `updateRules`, m `updateWidget`, m `setStatus`, m `applyTemplate` |
| `sources` | q `listByBot`, q `get`, m `createUrl`, m `createText`, m `generateUploadUrl`, m `createFile`, m `refresh`, m `remove`, i m `setStatus`, i a `run` |
| `ingest/*` | i a `crawl`, i a `parseFile`, i a `ocrImage`, i a `extractFacts`, i a `embedFacts` |
| `facts` | q `list` (by status/category/source, paginated), q `get`, q `reviewQueue`, m `confirm`, m `reject`, m `edit` (creates new fact, supersedes old), m `createManual`, m `restore`, i q `byIds` |
| `conflicts` | q `listOpen`, m `resolve`, i m `detect` |
| `interview` | q `thread`, a `answer` (owner reply → extract facts → next question), m `skipTopic` |
| `answer` | i a `respond` (see doc 06), i q `retrieve`, i m `recordTurn` |
| `sandbox` | a `ask` (runs `respond` with `channel: "sandbox"` and returns inspector data), q `cases`, m `saveCase`, a `runCases` |
| `conversations` | q `list` (paginated, filters), q `get`, q `messages`, m `takeOver`, m `handBack`, m `ownerReply`, m `resolve`, m `markRead` |
| `unanswered` | q `list`, m `answer` (creates fact + replies), m `dismiss`, i m `record` |
| `widget` | http `POST /widget/session`, m `send`, q `history`, m `captureContact`, m `heartbeat` |
| `channels/whatsapp` | http `GET/POST /webhooks/whatsapp`, a `connect`, a `sendMessage`, a `sendTemplate` |
| `channels/instagram` | http `GET/POST /webhooks/instagram`, a `connect`, a `sendMessage` |
| `products` | q `list`, m `upsert`, m `remove` (mirrors to facts) |
| `payments` | a `createLink`, http `POST /webhooks/paystack`, q `list` |
| `leads` | q `list`, a `exportCsv`, a `syncToSheet`, i m `upsertFromConversation` |
| `insights` | q `overview` (range), q `chartSeries`, q `topQuestions`, q `revenue`, i m `rollupDaily` |
| `digest` | i a `generateWeekly`, i a `sendWeekly`, q `latest` |
| `notifications` | q `list`, q `unreadCount`, m `markRead`, i m `create`, i a `deliverExternal` |
| `activity` | q `list` (paginated, filters), m `rollback`, i m `log` |
| `assistant` | q `thread`, a `ask` (tool-calling over internal functions), m `applyAction`, m `dismissAction` |
| `billing` | q `current`, a `startCheckout`, http `POST /webhooks/paystack` (subscription events), q `usage`, i m `enforce` |
| `agency` | q `clients`, m `createClient`, m `setBranding`, m `createShareLink`, q `clientReport` (public via token) |
| `usage` | i m `increment`, i q `check` |
| `crons.ts` | hourly `sources.refreshDue`; daily `insights.rollupDaily`, `facts.markStale`; weekly `digest.generateWeekly`; hourly `widgetSessions` cleanup |

## 3. Conventions
- Names: camelCase functions, snake-free. Table names plural, ids typed with `Id<"table">`.
- Return only the fields the UI needs. Never return `embedding`, secrets, or other tenants' ids.
- Every mutation that changes knowledge writes a `activity` row via `activity.log`.
- Seed script `convex/seed.ts` inserts only `plans` and `templates`. It is idempotent.
