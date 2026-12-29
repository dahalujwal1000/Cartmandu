import { expect, vi } from "vitest";

import { refusals } from "./contract";

type Handler = (request: Request) => Response | Promise<Response>;

export function json(body: unknown, status = 200): Response {
  return new Response(status === 204 ? null : JSON.stringify(body), {
    status,
    headers: { "Content-Type": status >= 400 ? "application/problem+json" : "application/json" },
  });
}

export function problem(status: number, code: string, detail = code): Response {
  return json({ type: "about:blank", title: detail, status, detail, code }, status);
}

export const EMPTY_CART = {
  groups: [],
  item_count: 0,
  subtotal_paisa: 0,
  delivery_fee_paisa: 0,
  total_paisa: 0,
  can_checkout: false,
};

export const LOCATIONS = {
  provinces: [
    { name_en: "Bagmati", name_ne: "बागमती", districts: ["Bhaktapur", "Kathmandu", "Lalitpur"] },
    { name_en: "Gandaki", name_ne: "गण्डकी", districts: ["Gorkha", "Kaski"] },
  ],
};

export const NO_ADS = {
  promo: null,
  leaderboard: [],
  sponsored: [],
  split_paid: null,
  split_house: null,
  brand_row: null,
};

export const HEALTH = { status: "ok", version: "0.1.0", environment: "test" };

/**
 * Route fetch calls by "METHOD /path". Unmatched requests fail the test loudly, and so does a
 * request that the API would refuse for its address (contract.ts).
 * Defaults: health is OK, nobody is signed in and the catalogue is empty.
 */
export function mockApi(routes: Record<string, Handler> = {}) {
  const handlers: Record<string, Handler> = {
    "GET /api/v1/health": () => json(HEALTH),
    "GET /api/v1/auth/me": () => problem(401, "not_authenticated"),
    "POST /api/v1/auth/refresh": () => problem(401, "not_authenticated"),
    "GET /api/v1/auth/google/config": () => json({ client_id: null }),
    // A shop that can send codes and emails, as on a developer's computer.
    "GET /api/v1/site/policies": () => json({ phone_sign_in: true, password_reset: true }),
    "GET /api/v1/categories": () => json([]),
    "GET /api/v1/products": () => json({ items: [], next_cursor: null }),
    "GET /api/v1/cart": () => json(EMPTY_CART),
    // A shopper's orders: none, unless a test says otherwise.
    "GET /api/v1/orders": () => json({ items: [], next_cursor: null }),
    "GET /api/v1/locations": () => json(LOCATIONS),
    "GET /api/v1/notifications/unread": () => json({ unread: 0 }),
    // Chat (N14): no conversations, unless a test says otherwise.
    "GET /api/v1/chat/threads": () => json({ items: [], unread_total: 0 }),
    "GET /api/v1/recommendations": () => json({ items: [], fallback: false, model_version: null }),
    "GET /api/v1/ads/home": () => json(NO_ADS),
    // Real deals (N8): none, unless a test says otherwise.
    "GET /api/v1/deals": () => json({ items: [], next_cursor: null }),
    // Festival sales (N9): none running, unless a test says otherwise.
    "GET /api/v1/sales/current": () => json([]),
    // The shop's own look, so no test depends on today's date (setup.ts, ADR 0038).
    "GET /api/v1/festival/look": () => json({ look: "classic" }),
    "GET /api/v1/festival/picks": () => json({ district: "Kathmandu", items: [] }),
    "GET /api/v1/festival/gifts": () =>
      json({ district: "Kathmandu", items: [], total: 0, people: [], budgets: [] }),
    "POST /api/v1/ads/events": () => json(null, 204),
    // Any product's questions (M7): none, unless a test says otherwise.
    ...Object.fromEntries(
      Object.keys(routes)
        .filter((k) => /^GET \/api\/v1\/products\/[^/]+$/.test(k))
        .map((k) => [`${k}/questions`, () => json({ items: [], total: 0, next_offset: null })]),
    ),
    // Nothing goes with a product (ADR 0045), unless a test says otherwise.
    ...Object.fromEntries(
      Object.keys(routes)
        .filter((k) => /^GET \/api\/v1\/products\/[^/]+$/.test(k))
        .map((k) => [`${k}/together`, () => json({ items: [] })]),
    ),
    // Any product page counts one view (N16).
    ...Object.fromEntries(
      Object.keys(routes)
        .filter((k) => /^GET \/api\/v1\/products\/[^/]+$/.test(k))
        .map((k) => [`POST ${k.slice(4)}/viewed`, () => json(null, 204)]),
    ),
    ...routes,
  };
  const requests: Request[] = [];
  const spy = vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
    const request =
      input instanceof Request ? input : new Request(new URL(String(input), location.href), init);
    requests.push(request.clone());
    const key = `${request.method} ${new URL(request.url).pathname}`;
    const handler = handlers[key];
    if (!handler) throw new Error(`Unmocked request: ${key}`);
    expect.soft(refusals(request), `The API would refuse ${key}`).toEqual([]);
    return handler(request);
  });
  return { spy, requests };
}
