import { readFileSync } from "node:fs";
import { resolve } from "node:path";

import { describe, expect, it, vi } from "vitest";

type Listener = (event: unknown) => void;

/** Runs public/sw.js as a browser would, and says whether it takes a request into its own hands. */
function answers(path: string, mode = "navigate"): boolean {
  const listeners: Record<string, Listener> = {};
  const self = {
    location: { origin: "https://shop.test" },
    addEventListener: (name: string, listener: Listener) => (listeners[name] = listener),
  };
  const caches = { match: async () => undefined, open: async () => ({ put: () => undefined }) };
  const code = readFileSync(resolve(__dirname, "../../public/sw.js"), "utf8");
  new Function("self", "caches", "fetch", code)(self, caches, async () => new Response("page"));

  const respondWith = vi.fn();
  const request = { method: "GET", url: `https://shop.test${path}`, mode };
  listeners.fetch!({ request, respondWith });
  return respondWith.mock.calls.length > 0;
}

describe("the service worker", () => {
  it("keeps the shop's page for days without internet", () => {
    expect(answers("/products/kettle-1")).toBe(true);
  });

  it("leaves the Android app alone, or it would open in place of the shop without internet", () => {
    expect(answers("/downloads/cartmandu-7.apk")).toBe(false);
  });

  it("never keeps what the API says", () => {
    expect(answers("/api/v1/cart", "cors")).toBe(false);
  });
});
