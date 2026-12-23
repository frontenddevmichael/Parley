import { afterEach, describe, expect, test, vi } from "vitest";
import { api, internal } from "../convex/_generated/api";
import {
  MAX_CRAWL_PAGES,
  extractSameOriginLinks,
  isAllowedByRobots,
  parseRobotsDisallow,
  pathPriority,
} from "../convex/lib/crawl";
import { asUser, createUser, createWorkspaceFor, setup } from "./helpers";

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

const html = (body: string) => `<html><body>${body}</body></html>`;

describe("T1.7 URL crawl helpers", () => {
  test("keeps same-origin page links and drops assets, anchors, mail and other sites", () => {
    const page = `
      <a href="/prices">Prices</a>
      <a href="/faq#delivery">FAQ</a>
      <a href="/prices">Prices again</a>
      <a href="https://shop.example/policies">Policies</a>
      <a href="https://other.example/prices">Other site</a>
      <a href="mailto:hi@shop.example">Mail</a>
      <a href="tel:+2348000000000">Phone</a>
      <a href="#top">Top</a>
      <a href="/brochure.pdf">PDF</a>
      <a href="/logo.png">Logo</a>
      <a href='javascript:void(0)'>Script</a>
    `;
    const links = extractSameOriginLinks(page, "https://shop.example/");
    expect(links).toEqual([
      "https://shop.example/prices",
      "https://shop.example/faq",
      "https://shop.example/policies",
    ]);
  });

  test("returns no links for a bad base address", () => {
    expect(extractSameOriginLinks('<a href="/x">x</a>', "not a url")).toEqual([]);
  });

  test("prioritises pricing, product, delivery, and policy paths first", () => {
    expect(pathPriority("https://shop.example/prices")).toBeLessThan(pathPriority("https://shop.example/about"));
    expect(pathPriority("https://shop.example/delivery")).toBeLessThan(pathPriority("https://shop.example/team"));
    expect(pathPriority("https://shop.example/faq")).toBeLessThan(pathPriority("https://shop.example/blog"));
  });

  test("reads Disallow rules for all crawlers and ignores groups for named bots", () => {
    const robots = [
      "# comment",
      "User-agent: Googlebot",
      "Disallow: /only-google",
      "",
      "User-agent: *",
      "Disallow: /private",
      "Disallow: /cart/ ",
      "Allow: /prices",
    ].join("\n");
    const rules = parseRobotsDisallow(robots);
    expect(rules).toEqual(["/private", "/cart/"]);
    expect(isAllowedByRobots("https://shop.example/prices", rules)).toBe(true);
    expect(isAllowedByRobots("https://shop.example/private/stock", rules)).toBe(false);
    expect(isAllowedByRobots("https://shop.example/only-google", rules)).toBe(true);
    expect(isAllowedByRobots("not a url", rules)).toBe(false);
    expect(MAX_CRAWL_PAGES).toBeGreaterThan(1);
  });
});

describe("T1.7 URL crawl through extractSource", () => {
  test("crawls prioritised same-origin pages, respects robots.txt, and counts pages against the plan", async () => {
    const t = setup();
    await t.mutation(internal.seed.seed, {});
    vi.stubEnv("OPENROUTER_API_KEY", "");
    vi.stubEnv("ANTHROPIC_API_KEY", "");
    vi.stubEnv("EXTRACT_MODEL", "");
    const owner = await createUser(t, "amaka@example.com");
    const workspaceId = await createWorkspaceFor(t, owner, "Maison Ola");
    const botId = await asUser(t, owner).mutation(api.bots.create, {
      workspaceId: workspaceId as never,
      name: "Maison Ola Assistant",
      templateKey: "fashion",
    });
    const sourceId = await asUser(t, owner).mutation(api.sources.createUrl, {
      botId: botId as never,
      url: "https://shop.example/",
    });

    const long = "Delivery within Lagos costs ₦2,500 and takes two working days. ".repeat(4);
    const pages: Record<string, string> = {
      "https://shop.example/": html(
        `<a href="/private/stock">Stock</a><a href="/about">About</a><a href="/prices">Prices</a><p>${long}</p>`,
      ),
      "https://shop.example/robots.txt": "User-agent: *\nDisallow: /private",
      "https://shop.example/prices": html(`<p>${long}</p>`),
      "https://shop.example/about": html(`<p>${long}</p>`),
    };
    const called: string[] = [];
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
      called.push(url);
      const body = pages[url];
      if (!body) return new Response("Not found", { status: 404 });
      const type = url.endsWith("robots.txt") ? "text/plain" : "text/html";
      return new Response(body, { status: 200, headers: { "content-type": type } });
    });
    vi.stubGlobal("fetch", fetchMock);

    await expect(t.action(internal.ingest.extract.extractSource, { sourceId })).rejects.toThrow(/AI is not configured/i);

    expect(called).toEqual([
      "https://shop.example/",
      "https://shop.example/robots.txt",
      "https://shop.example/prices",
      "https://shop.example/about",
    ]);
    expect(called).not.toContain("https://shop.example/private/stock");
    const usage = await t.query(internal.usage.check, {
      workspaceId: workspaceId as never,
      metric: "pagesCrawled",
    });
    expect(usage).toMatchObject({ used: 3, limit: 25 });
  });
});
