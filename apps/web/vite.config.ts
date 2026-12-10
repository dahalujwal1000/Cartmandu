import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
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

export default defineConfig({
  plugins: [react(), tailwindcss()],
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
