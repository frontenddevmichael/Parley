import { defineConfig, loadEnv } from "vite";
import path from "node:path";

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, path.resolve(__dirname, ".."), "");
  return {
    define: {
      __PARLEY_API_BASE__: JSON.stringify(env.VITE_CONVEX_SITE_URL ?? "https://frugal-mole-772.convex.site"),
      __PARLEY_CONVEX_URL__: JSON.stringify(env.VITE_CONVEX_URL ?? "https://frugal-mole-772.convex.cloud"),
    },
    build: {
      outDir: path.resolve(__dirname, "dist"),
      emptyOutDir: true,
      lib: {
        entry: path.resolve(__dirname, "src/main.ts"),
        name: "ParleyWidget",
        formats: ["iife"],
        fileName: () => "widget.js",
      },
    },
  };
});
