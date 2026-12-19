import { httpRouter } from "convex/server";
import { httpAction } from "./_generated/server";
import { internal } from "./_generated/api";
import { auth } from "./auth";
import { rateLimiter } from "./lib/ratelimit";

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
