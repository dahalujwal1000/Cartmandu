import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { brotliCompressSync } from "node:zlib";

import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import type { Plugin } from "vite";
import { defineConfig } from "vitest/config";

// Sent with every page by the dev server and `vite preview` (ADR 0021). nginx sends the same
// headers plus the content security policy in production (nginx/security-headers.conf).
const BASE_HEADERS = {
  "X-Content-Type-Options": "nosniff",
  "X-Frame-Options": "DENY",
  "Referrer-Policy": "strict-origin-when-cross-origin",
  "Permissions-Policy": "camera=(), microphone=(), geolocation=(), payment=()",
};

// The production content security policy lives with nginx, which serves the built app
// (nginx/security-headers.conf, M13). The dev server cannot use one: hot reload injects inline
// scripts.

/** A Brotli copy next to every script and stylesheet of the build: about 15% smaller than gzip.
 * The live site's server sends it (infra/railway/serve.py); nginx packs with gzip itself. */
const brotliCopies: Plugin = {
  name: "brotli-copies",
  apply: "build",
  writeBundle({ dir }, files) {
    for (const name of Object.keys(files).filter((file) => /\.(js|css)$/.test(file))) {
      const file = join(dir!, name);
      writeFileSync(`${file}.br`, brotliCompressSync(readFileSync(file)));
    }
  },
};

export default defineConfig({
  plugins: [react(), tailwindcss(), brotliCopies],
  build: {
    // A small font inside the stylesheet is downloaded by everyone, also when no letter of it is
    // on the page. As a file it comes when it is needed (src/styles/fonts.css).
    assetsInlineLimit: (file) => (file.endsWith(".woff2") ? false : undefined),
  },
  server: {
    // This machine only. The container passes --host 0.0.0.0 itself, and compose publishes
    // the port on 127.0.0.1 unless WEB_BIND says otherwise (docker-compose.yml).
    port: 5173,
    headers: BASE_HEADERS,
    // In the container, file events from the bind-mounted src/ can be missed, and Vite then
    // serves an old module until restarted. Polling there is cheap and always sees the edit.
    watch: process.env.VITE_WATCH_POLLING ? { usePolling: true, interval: 300 } : undefined,
    proxy: {
      // The browser only talks to /api on the same origin; Vite forwards it to FastAPI.
      "/api": {
        target: process.env.VITE_API_PROXY_TARGET ?? "http://localhost:8000",
        changeOrigin: true,
      },
      // Crawler files come from the API, which knows the site's address (M9).
      "^/(sitemap\\.xml|robots\\.txt)$": {
        target: process.env.VITE_API_PROXY_TARGET ?? "http://localhost:8000",
        changeOrigin: true,
        rewrite: (path) => `/api/v1${path}`,
      },
    },
  },
  preview: {
    headers: BASE_HEADERS,
  },
  test: {
    environment: "jsdom",
    setupFiles: ["./src/tests/setup.ts"],
    css: false,
  },
});
