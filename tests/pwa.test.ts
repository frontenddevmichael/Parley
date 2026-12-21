import { existsSync, readFileSync, statSync } from "node:fs";
import { describe, expect, test } from "vitest";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("..", import.meta.url));

function read(rel: string): string {
  return readFileSync(`${root}/${rel}`, "utf8");
}

describe("T7.7 PWA assets", () => {
  test("manifest is valid, installable-sized, and every icon exists as a PNG", () => {
    const manifest = JSON.parse(read("public/manifest.webmanifest")) as {
      name: string;
      short_name: string;
      start_url: string;
      scope: string;
      display: string;
      theme_color: string;
      background_color: string;
      icons: Array<{ src: string; sizes: string; type: string; purpose?: string }>;
    };
    expect(manifest.name).toBe("Parley");
    expect(manifest.short_name).toBe("Parley");
    expect(manifest.start_url).toBe("/app");
    expect(manifest.scope).toBe("/");
    expect(manifest.display).toBe("standalone");
    expect(manifest.theme_color).toMatch(/^#[0-9a-f]{6}$/i);
    expect(manifest.background_color).toMatch(/^#[0-9a-f]{6}$/i);
    const sizes = manifest.icons.map((icon) => `${icon.sizes}:${icon.purpose ?? "any"}`);
    expect(sizes).toContain("192x192:any");
    expect(sizes).toContain("512x512:any");
    expect(sizes).toContain("512x512:maskable");
    for (const icon of manifest.icons) {
      expect(icon.type).toBe("image/png");
      const file = `${root}/public${icon.src}`;
      expect(existsSync(file)).toBe(true);
      const bytes = readFileSync(file);
      expect(bytes.subarray(0, 8).toString("hex")).toBe("89504e470d0a1a0a");
      const width = bytes.readUInt32BE(16);
      const height = bytes.readUInt32BE(20);
      expect(`${width}x${height}`).toBe(icon.sizes);
      expect(statSync(file).size).toBeGreaterThan(1000);
    }
    expect(existsSync(`${root}/public/icons/apple-touch-icon.png`)).toBe(true);
  });

  test("index.html links the manifest, icons and theme colour", () => {
    const html = read("index.html");
    expect(html).toContain('rel="manifest" href="/manifest.webmanifest"');
    expect(html).toContain('rel="apple-touch-icon" href="/icons/apple-touch-icon.png"');
    expect(html).toContain('name="theme-color"');
    expect(html).toContain('rel="icon"');
  });

  test("service worker caches only static same-origin assets and never navigations or mutations", () => {
    const sw = read("public/sw.js");
    expect(sw).toContain('request.method !== "GET"');
    expect(sw).toContain("url.origin !== self.location.origin");
    expect(sw).toContain("STATIC_PREFIXES");
    expect(sw).toContain('"/assets/"');
    expect(sw).toContain('"/icons/"');
    expect(sw).toContain("if (!isStaticAsset(url)) return;");
    expect(sw).not.toContain("navigate");
    expect(sw).not.toContain("mode ===");
    expect(sw).not.toContain("request.method === \"POST\"");
    const beforeGuard = sw.slice(sw.indexOf('addEventListener("fetch"'), sw.indexOf("if (!isStaticAsset(url)) return;"));
    expect(beforeGuard).not.toContain("cache.put");
    const afterGuard = sw.slice(sw.indexOf("if (!isStaticAsset(url)) return;"));
    expect(afterGuard).toContain("cache.put");
    expect(afterGuard).not.toContain("cache.addAll");
  });
});
