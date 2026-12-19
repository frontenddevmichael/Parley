import { chromium } from "@playwright/test";
import { ConvexHttpClient } from "convex/browser";
import { readFileSync } from "node:fs";
import path from "node:path";

const BASE = "http://127.0.0.1:5173";
const ROOT = process.cwd();
const env = Object.fromEntries(
  readFileSync(path.join(ROOT, ".env.local"), "utf8")
    .split("\n")
    .map((line) => line.match(/^([A-Z0-9_]+)=(.*)$/))
    .filter(Boolean)
    .map((m) => [m[1], m[2].trim()]),
);

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const browser = await chromium.launch();
try {
  const context = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  const page = await context.newPage();
  await page.goto(`${BASE}/login`, { waitUntil: "networkidle" });
  await page.getByRole("button", { name: "Use the test account (dev only)" }).click();
  await page.waitForURL("**/app", { timeout: 20000 });
  await page.waitForTimeout(1200);
  const state = await context.storageState();
  const jwt = state.origins.flatMap((o) => o.localStorage).find((item) => item.name.startsWith("__convexAuthJWT_"))?.value;
  if (!jwt) throw new Error("No auth token.");
  const client = new ConvexHttpClient(env.VITE_CONVEX_URL);
  client.setAuth(jwt);

  const current = await client.query("workspaces:current", {});
  const workspaceId = current.workspace._id;
  const bots = await client.query("bots:list", { workspaceId });
  const botId = bots[0]._id;
  const bot = await client.query("bots:get", { botId });
  console.log("bot", bot.bot.name, "status", bot.bot.status, "domains", bot.bot.widget.allowedDomains);
  if (!bot.bot.widget.allowedDomains.includes("127.0.0.1")) {
    await client.mutation("bots:updateWidget", { botId, allowedDomains: [...bot.bot.widget.allowedDomains, "127.0.0.1"] });
  }
  if (bot.bot.status !== "live") await client.mutation("bots:setStatus", { botId, status: "live" });

  // 1. Live extraction + embeddings from a pasted text source.
  const sourceId = await client.mutation("sources:createText", {
    botId,
    title: `Live check ${new Date().toISOString()}`,
    text: "Delivery within Lagos costs ₦2,500 and takes 2 working days. Returns are accepted within 7 days with a receipt. You can pay on delivery in Lagos.",
  });
  let source = null;
  for (let i = 0; i < 40; i++) {
    await sleep(1500);
    source = await client.query("sources:get", { sourceId });
    if (source.source.status === "ready" || source.source.status === "failed") break;
  }
  console.log("source status", source?.source.status, "error", source?.source.error ?? "", "facts", source?.source.factCount);
  if (source?.source.status === "failed") throw new Error(`Source failed: ${source.source.error}`);

  const pending = await client.query("facts:list", {
    botId,
    status: "pending",
    paginationOpts: { numItems: 100, cursor: null },
  });
  console.log("pending facts", pending.items.length);
  for (const fact of pending.items.slice(0, 12)) {
    await client.mutation("facts:confirm", { factId: fact._id });
  }
  await sleep(1500);

  // 2. Widget session + live grounded answer with sources.
  const sessionRes = await fetch(`${env.VITE_CONVEX_SITE_URL}/widget/session`, {
    method: "POST",
    headers: { "content-type": "application/json", origin: BASE },
    body: JSON.stringify({ publicKey: bot.bot.publicKey }),
  });
  const session = await sessionRes.json();
  if (!sessionRes.ok) throw new Error(`Session failed ${sessionRes.status} ${JSON.stringify(session)}`);
  const q1 = "How much is delivery within Lagos?";
  const send1 = await client.action("widget:send", { token: session.token, text: q1 });
  console.log("widget send 1", JSON.stringify(send1));
  const conv = await client.query("conversations:messages", { conversationId: session.conversationId });
  const botMsgs = conv.filter((m) => m.role === "bot");
  const lastBot = botMsgs[botMsgs.length - 1];
  console.log("bot answer:", lastBot?.content);
  console.log("bot meta:", JSON.stringify(lastBot?.meta));
  console.log("bot facts:", JSON.stringify(lastBot?.facts?.map((f) => f.statement)));

  // 3. Unknown question escalates, records unanswered, notifies, and collects contact.
  const session2Res = await fetch(`${env.VITE_CONVEX_SITE_URL}/widget/session`, {
    method: "POST",
    headers: { "content-type": "application/json", origin: BASE },
    body: JSON.stringify({ publicKey: bot.bot.publicKey }),
  });
  const session2 = await session2Res.json();
  const unknown = "Do you sell laptops?";
  const send2 = await client.action("widget:send", { token: session2.token, text: unknown });
  console.log("widget send 2", JSON.stringify(send2));
  const unanswered = await client.query("unanswered:list", { botId });
  console.log("unanswered count", unanswered.length, "latest", unanswered[0]?.question);
  const contact = await client.mutation("widget:captureContact", {
    token: session2.token,
    name: "Live Check Customer",
    phone: "08000000000",
  });
  console.log("captureContact", JSON.stringify(contact));

  // 4. Owner answers once; same question is answered by the bot from the new fact.
  await client.mutation("conversations:takeOver", { conversationId: session2.conversationId });
  const reply = await client.mutation("conversations:ownerReply", {
    conversationId: session2.conversationId,
    content: "No, we do not sell laptops. We sell phones and phone accessories.",
    remember: true,
  });
  console.log("reply factId", reply.factId ? "created" : "missing");
  await sleep(6000);
  const session3Res = await fetch(`${env.VITE_CONVEX_SITE_URL}/widget/session`, {
    method: "POST",
    headers: { "content-type": "application/json", origin: BASE },
    body: JSON.stringify({ publicKey: bot.bot.publicKey }),
  });
  const session3 = await session3Res.json();
  const send3 = await client.action("widget:send", { token: session3.token, text: unknown });
  console.log("widget send 3 (same question after owner reply)", JSON.stringify(send3));
  const conv3 = await client.query("conversations:messages", { conversationId: session3.conversationId });
  const last3 = conv3.filter((m) => m.role === "bot").pop();
  console.log("bot answer 3:", last3?.content);
  console.log("bot facts 3:", JSON.stringify(last3?.facts?.map((f) => f.statement)));

  // 5. Sandbox live answer marks setup tested.
  const sandbox = await client.action("sandbox:ask", {
    botId,
    question: "What is your return policy?",
  });
  console.log("sandbox", JSON.stringify({ decision: sandbox.decision, answer: sandbox.answer }));
  const after = await client.query("workspaces:current", {});
  console.log("setup.tested", after.workspace.setup.tested);

  // 6. Interview live extraction.
  const interview = await client.action("interview:answer", {
    botId,
    content: "We are open Monday to Saturday, from 9am to 6pm.",
  });
  console.log("interview extracted", interview.extracted.length, interview.extracted[0]?.statement ?? "");
} finally {
  await browser.close();
}
