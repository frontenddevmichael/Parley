import { httpRouter } from "convex/server";
import { httpAction } from "./_generated/server";
import { internal } from "./_generated/api";
import { auth } from "./auth";
import { rateLimiter } from "./lib/ratelimit";
import { parseInboundMessages, verifyChallenge, verifyMetaSignature } from "./lib/whatsapp";
import { parseInboundInstagramMessages } from "./lib/instagram";
import { decrypt } from "./lib/crypto";
import { parsePaystackSubscriptionEvent, verifyPaystackSignature } from "./lib/paystack";

const http = httpRouter();

auth.addHttpRoutes(http);

http.route({
  path: "/health",
  method: "GET",
  handler: httpAction(async () => new Response(JSON.stringify({ ok: true }), {
    status: 200,
    headers: { "content-type": "application/json" },
  })),
});

http.route({
  path: "/widget/session",
  method: "OPTIONS",
  handler: httpAction(async (_ctx, request) => {
    const origin = request.headers.get("origin") ?? "";
    return new Response(null, {
      status: 204,
      headers: corsHeaders(origin, "POST, OPTIONS"),
    });
  }),
});

http.route({
  path: "/widget/session",
  method: "POST",
  handler: httpAction(async (ctx, request) => {
    const origin = request.headers.get("origin") ?? "";
    if (!origin) {
      return json({ error: "Missing origin." }, 403, {});
    }
    let body: { publicKey?: unknown };
    try {
      body = (await request.json()) as { publicKey?: unknown };
    } catch {
      return json({ error: "Invalid request." }, 400, corsHeaders(origin));
    }
    if (typeof body.publicKey !== "string" || !body.publicKey.trim()) {
      return json({ error: "Missing widget key." }, 400, corsHeaders(origin));
    }
    const limit = await rateLimiter.limit(ctx, "widgetSession", { key: origin });
    if (!limit.ok) {
      return json({ error: "Too many requests. Try again in a moment." }, 429, corsHeaders(origin));
    }
    try {
      const result = await ctx.runMutation(internal.widgetInternal.createSession, {
        publicKey: body.publicKey.trim(),
        origin,
      });
      return json(result, 200, corsHeaders(origin));
    } catch (error) {
      const message = error instanceof Error ? error.message : "This widget cannot start.";
      return json({ error: message }, 403, corsHeaders(origin));
    }
  }),
});

http.route({
  path: "/webhooks/whatsapp",
  method: "GET",
  handler: httpAction(async (_ctx, request) => {
    const url = new URL(request.url);
    const verifyToken = process.env.META_VERIFY_TOKEN;
    if (!verifyToken) {
      return new Response("WhatsApp is not configured.", { status: 503 });
    }
    const challenge = verifyChallenge({
      mode: url.searchParams.get("hub.mode"),
      token: url.searchParams.get("hub.verify_token"),
      challenge: url.searchParams.get("hub.challenge"),
      verifyToken,
    });
    if (!challenge) {
      return new Response("Verification failed.", { status: 403 });
    }
    return new Response(challenge, {
      status: 200,
      headers: { "content-type": "text/plain" },
    });
  }),
});

http.route({
  path: "/webhooks/whatsapp",
  method: "POST",
  handler: httpAction(async (ctx, request) => {
    const appSecret = process.env.META_APP_SECRET;
    if (!appSecret) {
      return json({ error: "WhatsApp is not configured." }, 503, {});
    }
    const rawBody = await request.text();
    const valid = await verifyMetaSignature(
      rawBody,
      request.headers.get("x-hub-signature-256"),
      appSecret,
    );
    if (!valid) {
      await ctx.runMutation(internal.channels.whatsappInternal.logWebhookEvent, {
        level: "warn",
        message: "Rejected a WhatsApp webhook with a bad signature.",
      });
      return json({ error: "Invalid signature." }, 401, {});
    }
    let payload: unknown;
    try {
      payload = JSON.parse(rawBody);
    } catch {
      return json({ error: "Invalid payload." }, 400, {});
    }
    const messages = parseInboundMessages(payload);
    for (const message of messages) {
      try {
        if (message.audio) {
          await ctx.runAction(internal.channels.whatsappInternal.ingestAudioMessage, {
            phoneNumberId: message.phoneNumberId,
            messageId: message.messageId,
            from: message.from,
            ...(message.profileName ? { profileName: message.profileName } : {}),
            audio: message.audio,
          });
        } else {
          await ctx.runMutation(internal.channels.whatsappInternal.ingestMessage, message);
        }
      } catch (error) {
        await ctx.runMutation(internal.channels.whatsappInternal.logWebhookEvent, {
          level: "error",
          message: `Could not store a WhatsApp message: ${
            error instanceof Error ? error.message.slice(0, 160) : "unknown error"
          }`,
        });
      }
    }
    return json({ received: messages.length }, 200, {});
  }),
});

http.route({
  path: "/webhooks/instagram",
  method: "GET",
  handler: httpAction(async (_ctx, request) => {
    const url = new URL(request.url);
    const verifyToken = process.env.META_VERIFY_TOKEN;
    if (!verifyToken) {
      return new Response("Instagram is not configured.", { status: 503 });
    }
    const challenge = verifyChallenge({
      mode: url.searchParams.get("hub.mode"),
      token: url.searchParams.get("hub.verify_token"),
      challenge: url.searchParams.get("hub.challenge"),
      verifyToken,
    });
    if (!challenge) {
      return new Response("Verification failed.", { status: 403 });
    }
    return new Response(challenge, {
      status: 200,
      headers: { "content-type": "text/plain" },
    });
  }),
});

http.route({
  path: "/webhooks/instagram",
  method: "POST",
  handler: httpAction(async (ctx, request) => {
    const appSecret = process.env.META_APP_SECRET;
    if (!appSecret) {
      return json({ error: "Instagram is not configured." }, 503, {});
    }
    const rawBody = await request.text();
    const valid = await verifyMetaSignature(
      rawBody,
      request.headers.get("x-hub-signature-256"),
      appSecret,
    );
    if (!valid) {
      await ctx.runMutation(internal.channels.instagramInternal.logWebhookEvent, {
        level: "warn",
        message: "Rejected an Instagram webhook with a bad signature.",
      });
      return json({ error: "Invalid signature." }, 401, {});
    }
    let payload: unknown;
    try {
      payload = JSON.parse(rawBody);
    } catch {
      return json({ error: "Invalid payload." }, 400, {});
    }
    const messages = parseInboundInstagramMessages(payload);
    for (const message of messages) {
      try {
        await ctx.runMutation(internal.channels.instagramInternal.ingestMessage, message);
      } catch (error) {
        await ctx.runMutation(internal.channels.instagramInternal.logWebhookEvent, {
          level: "error",
          message: `Could not store an Instagram message: ${
            error instanceof Error ? error.message.slice(0, 160) : "unknown error"
          }`,
        });
      }
    }
    return json({ received: messages.length }, 200, {});
  }),
});

http.route({
  path: "/webhooks/paystack",
  method: "POST",
  handler: httpAction(async (ctx, request) => {
    const rawBody = await request.text();
    const signature = request.headers.get("x-paystack-signature");
    if (!signature) return json({ error: "Missing signature." }, 401, {});
    let payload: {
      event?: unknown;
      data?: {
        reference?: unknown;
        amount?: unknown;
        metadata?: { botId?: unknown };
      };
    };
    try {
      payload = JSON.parse(rawBody) as typeof payload;
    } catch {
      return json({ error: "Invalid payload." }, 400, {});
    }
    const botId = typeof payload.data?.metadata?.botId === "string" ? payload.data.metadata.botId : null;
    let secret: string;
    if (botId) {
      const context: {
        workspaceId: string;
        secret: { ciphertext: string; iv: string } | null;
      } | null = await ctx.runQuery(internal.paymentsInternal.webhookContext, { botId });
      if (!context?.secret) {
        return json({ error: "Paystack is not configured for this workspace." }, 401, {});
      }
      try {
        secret = await decrypt(context.secret);
      } catch {
        return json({ error: "Paystack is not configured." }, 503, {});
      }
    } else {
      const platform = process.env.PAYSTACK_SECRET_KEY;
      if (!platform) return json({ error: "Paystack is not configured." }, 503, {});
      secret = platform;
    }
    const valid = await verifyPaystackSignature(rawBody, signature, secret);
    if (!valid) return json({ error: "Invalid signature." }, 401, {});
    const event = typeof payload.event === "string" ? payload.event : "";
    const reference = typeof payload.data?.reference === "string" ? payload.data.reference : "";
    if (botId) {
      if (event && reference) {
        await ctx.runMutation(internal.paymentsInternal.applyWebhook, {
          event,
          reference,
          ...(typeof payload.data?.amount === "number" ? { amountKobo: payload.data.amount } : {}),
        });
      }
    } else {
      const subscriptionEvent = parsePaystackSubscriptionEvent(payload);
      if (subscriptionEvent) {
        await ctx.runMutation(internal.billingInternal.applyWebhook, {
          event: subscriptionEvent.event,
          ...(subscriptionEvent.workspaceId ? { workspaceId: subscriptionEvent.workspaceId } : {}),
          ...(subscriptionEvent.planKey ? { planKey: subscriptionEvent.planKey } : {}),
          ...(subscriptionEvent.planCode ? { planCode: subscriptionEvent.planCode } : {}),
          ...(subscriptionEvent.subscriptionCode
            ? { subscriptionCode: subscriptionEvent.subscriptionCode }
            : {}),
          ...(subscriptionEvent.customerCode ? { customerCode: subscriptionEvent.customerCode } : {}),
          ...(subscriptionEvent.renewsAt ? { renewsAt: subscriptionEvent.renewsAt } : {}),
        });
      } else if (event && reference) {
        await ctx.runMutation(internal.paymentsInternal.applyWebhook, {
          event,
          reference,
          ...(typeof payload.data?.amount === "number" ? { amountKobo: payload.data.amount } : {}),
        });
      }
    }
    return json({ received: true }, 200, {});
  }),
});

function corsHeaders(origin: string, methods = "POST"): Record<string, string> {
  return {
    "content-type": "application/json",
    "access-control-allow-origin": origin,
    "access-control-allow-methods": methods,
    "access-control-allow-headers": "content-type",
    vary: "Origin",
  };
}

function json(payload: unknown, status: number, headers: Record<string, string>): Response {
  return new Response(JSON.stringify(payload), { status, headers });
}

export default http;
