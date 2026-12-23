import { defineConfig, loadEnv, type Plugin } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import path from "node:path";

/** Adds preconnect hints for the Clerk frontend API host and the Convex host. */
function originHints(mode: string): Plugin {
  const env = loadEnv(mode, process.cwd(), "");
  const hints: Array<{ rel: string; href: string; crossorigin?: string }> = [];

  const key = env.VITE_CLERK_PUBLISHABLE_KEY ?? "";
  const match = key.match(/^pk_(?:test|live)_(.+)$/);
  if (match) {
    try {
      const host = Buffer.from(match[1], "base64").toString("utf8").replace(/\$+$/, "").trim();
      if (/^[a-z0-9.-]+$/i.test(host)) {
        hints.push({ rel: "preconnect", href: `https://${host}`, crossorigin: "" });
        hints.push({ rel: "dns-prefetch", href: `https://${host}` });
      }
    } catch {
      // ignore malformed publishable keys; Clerk will report them at runtime
    }
  }
  if (env.VITE_CONVEX_URL) {
    try {
      const origin = new URL(env.VITE_CONVEX_URL).origin;
      hints.push({ rel: "preconnect", href: origin, crossorigin: "" });
      hints.push({ rel: "dns-prefetch", href: origin });
    } catch {
      // ignore malformed Convex URLs
    }
  }
  return {
    name: "parley-origin-hints",
    transformIndexHtml() {
      return hints.map((attrs) => ({ tag: "link", attrs, injectTo: "head" as const }));
    },
  };
}

export default defineConfig(({ mode }) => ({
  plugins: [react(), tailwindcss(), originHints(mode)],
  resolve: {
    alias: { "@": path.resolve(__dirname, "src") },
  },
}));
