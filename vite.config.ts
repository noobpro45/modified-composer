import { execSync } from "node:child_process";
import { resolve } from "node:path";
import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";
import "vite-react-ssg";
import ortPkg from "./node_modules/onnxruntime-web/package.json";
import pkg from "./package.json";
import wailsConfig from "./wails.json";
import { writeSeoAssets } from "./scripts/build-seo-assets";

const SITE_ORIGIN = "https://composer.betterlyrics.org";

// The commit a build came from, sent with shared timing data so results can be tied to the code that made them.
function buildCommit(): string {
  const fromCi = process.env.WORKERS_CI_COMMIT_SHA ?? process.env.GITHUB_SHA;
  if (fromCi) return fromCi.slice(0, 12);
  try {
    return execSync("git rev-parse --short=12 HEAD", { stdio: ["ignore", "pipe", "ignore"] })
      .toString()
      .trim();
  } catch (error) {
    console.warn("[vite] couldn't read the build commit", error);
    return "unknown";
  }
}

export default defineConfig({
  plugins: [react(), tailwindcss()],
  define: {
    __APP_VERSION__: JSON.stringify(pkg.version),
    __FORK_VERSION__: JSON.stringify(wailsConfig.info.productVersion),
    __ORT_VERSION__: JSON.stringify(ortPkg.version),
    __APP_COMMIT__: JSON.stringify(buildCommit()),
  },
  resolve: {
    alias: {
      "@": resolve(__dirname, "./src"),
    },
    conditions: ["onnxruntime-web-use-extern-wasm", "import", "module", "browser", "default"],
  },
  // Listening on IPv4 serves both localhost and 127.0.0.1, which the local preview frame needs.
  server: {
    host: "127.0.0.1",
    proxy: {
      "/audio": "http://localhost:7777",
      "/thumb": "http://localhost:7777",
      "/health": "http://localhost:7777",
      "/boidu-lyrics": {
        target: "https://lyrics-api.boidu.dev",
        changeOrigin: true,
        rewrite: (path) => path.replace(/^\/boidu-lyrics/, ""),
        headers: {
          Origin: "https://composer.betterlyrics.org",
          Referer: "https://composer.betterlyrics.org/",
        },
      },
      "/composer-models": {
        target: "https://models.composer.dacubeking.com",
        changeOrigin: true,
        rewrite: (path) => path.replace(/^\/composer-models/, ""),
        headers: {
          Origin: "https://composer.betterlyrics.org",
          Referer: "https://composer.betterlyrics.org/",
        },
      },
      "/google-translate": {
        target: "https://translate.googleapis.com",
        changeOrigin: true,
        rewrite: (path) => path.replace(/^\/google-translate/, "/translate_a/single"),
      },
    },
  },
  preview: { host: "127.0.0.1" },
  build: {
    sourcemap: true,
    rollupOptions: {
      input: {
        app: resolve(__dirname, "index.html"),
        "preview-frame": resolve(__dirname, "preview-frame.html"),
      },
    },
  },
  worker: {
    format: "es",
  },
  optimizeDeps: {
    exclude: ["onnxruntime-web"],
  },
  ssgOptions: {
    formatting: "none",
    crittersOptions: false,
    async onFinished(outDir) {
      await writeSeoAssets(outDir, SITE_ORIGIN);
    },
  },
});
