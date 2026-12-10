import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vitest/config";

// Sent with every page (ADR 0021). The dev server cannot use a content security policy: hot
// reload injects inline scripts. `vite preview` serves the real build, so it gets the full one.
const BASE_HEADERS = {
  "X-Content-Type-Options": "nosniff",
  "X-Frame-Options": "DENY",
  "Referrer-Policy": "strict-origin-when-cross-origin",
  "Permissions-Policy": "camera=(), microphone=(), geolocation=(), payment=()",
};

// Everything the built app loads from elsewhere: Google Fonts, Sign in with Google, product
// photos over https, and the eSewa sandbox payment form (apps/api/app/modules/payments/gateways.py).
// Khalti sends the buyer to its page with a normal link, which a policy does not limit.
const CONTENT_SECURITY_POLICY = [
  "default-src 'self'",
  "script-src 'self' https://accounts.google.com/gsi/client",
  // The hash is the button styles Google's sign-in script injects (style#googleidentityservice_
  // button_styles, checked 2026-12-09). If Google changes them, the browser console names the
  // new hash; the button still works without them, inside its own frame.
  "style-src 'self' https://fonts.googleapis.com https://accounts.google.com/gsi/style " +
    "'sha256-88QphsXJQwxKP9xXR175ZSMzpaq6Swzj9u3QQ+G2Wig='",
  // The same script sets style attributes. Those cannot run code; style elements still have to
  // match the line above.
  "style-src-attr 'unsafe-inline'",
  "font-src 'self' https://fonts.gstatic.com",
  "img-src 'self' data: https:",
  "connect-src 'self' https://accounts.google.com/gsi/",
  "frame-src https://accounts.google.com/gsi/",
  "form-action 'self' https://rc-epay.esewa.com.np",
  "frame-ancestors 'none'",
  "base-uri 'self'",
  "object-src 'none'",
].join("; ");

export default defineConfig({
  plugins: [react(), tailwindcss()],
  server: {
    // This machine only. The container passes --host 0.0.0.0 itself, and compose publishes
    // the port on 127.0.0.1 unless WEB_BIND says otherwise (docker-compose.yml).
    port: 5173,
    headers: BASE_HEADERS,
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
    headers: { ...BASE_HEADERS, "Content-Security-Policy": CONTENT_SECURITY_POLICY },
  },
  test: {
    environment: "jsdom",
    setupFiles: ["./src/tests/setup.ts"],
    css: false,
  },
});
