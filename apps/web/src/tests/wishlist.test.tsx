import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it } from "vitest";

import { json, mockApi } from "./mockApi";
import { renderApp } from "./renderApp";

const BUYER = {
  id: "00000000-0000-4000-8000-000000000001",
  email: "sita@example.com",
  full_name: "Sita Buyer",
  phone: null,
  role: "buyer",
  is_guest: false,
  seller_profile: null,
};

const KETTLE = {
  id: "p1",
  slug: "kettle",
  name_en: "Electric Kettle",
  name_ne: null,
  brand: "Himali",
  category: { slug: "kitchen", name_en: "Kitchen", name_ne: null },
  best_price_paisa: 180000,
  mrp_paisa: null,
  offer_count: 1,
  in_stock: true,
  cod_available: true,
  image: null,
};

const saved = (items: unknown[]) => json({ items, limit: 200 });
const ITEM = {
  product: KETTLE,
  saved_at: "2026-12-01T00:00:00Z",
  price_at_add_paisa: 200000,
  wants_stock_alert: true,
};

function signedIn(extra: Parameters<typeof mockApi>[0] = {}) {
  document.cookie = "tcn_csrf=csrf-token-123; path=/";
  return mockApi({ "GET /api/v1/auth/me": () => json(BUYER), ...extra });
}

afterEach(() => {
  document.cookie = "tcn_csrf=; expires=Thu, 01 Jan 1970 00:00:00 GMT; path=/";
});

describe("wishlist", () => {
  it("saves a product from its card", async () => {
    const { requests } = signedIn({
      "GET /api/v1/products": () => json({ items: [KETTLE], next_cursor: null }),
      "GET /api/v1/wishlist": () => saved([]),
      "PUT /api/v1/wishlist/kettle": () => saved([ITEM]),
    });
    const user = userEvent.setup();
    renderApp("/products");

    const heart = await screen.findByRole("button", {
      name: "Save Electric Kettle to your wishlist",
    });
    expect(heart).toHaveAttribute("aria-pressed", "false");
    await user.click(heart);
    expect(await screen.findByRole("button", { name: /Save Electric Kettle/ })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    expect(requests.some((r) => r.method === "PUT")).toBe(true);
  });

  it("asks guests to sign in instead", async () => {
    mockApi({ "GET /api/v1/products": () => json({ items: [KETTLE], next_cursor: null }) });
    renderApp("/products");
    expect(
      await screen.findByRole("link", { name: "Sign in to save Electric Kettle" }),
    ).toHaveAttribute("href", "/login");
  });

  it("lists saved products with the price when saved, and removes them", async () => {
    const { requests } = signedIn({
      "GET /api/v1/wishlist": () => saved([ITEM]),
      "PATCH /api/v1/wishlist/kettle": () => saved([{ ...ITEM, wants_stock_alert: false }]),
      "DELETE /api/v1/wishlist/kettle": () => saved([]),
    });
    const user = userEvent.setup();
    renderApp("/wishlist");

    expect(await screen.findByText("Was Rs. 2,000 when you saved it")).toBeVisible();
    await user.click(screen.getByLabelText("Tell me when it is back in stock"));
    const patch = requests.find((r) => r.method === "PATCH");
    expect(await patch!.json()).toEqual({ wants_stock_alert: false });
    await user.click(
      screen.getByRole("button", { name: "Remove Electric Kettle from your wishlist" }),
    );
    expect(await screen.findByText(/Nothing saved yet/)).toBeVisible();
  });

  it("words price alerts and links them to the product", async () => {
    const { requests } = signedIn({
      "POST /api/v1/notifications/n1/read": () => new Response(null, { status: 204 }),
      "GET /api/v1/products/kettle": () => json({}),
      "GET /api/v1/notifications": () =>
        json({
          items: [
            {
              id: "n1",
              kind: "buyer.price_drop",
              audience: "buyer",
              order_id: null,
              order_number: null,
              product_slug: "kettle",
              product_name: "Electric Kettle",
              price_paisa: 180000,
              created_at: "2026-12-10T05:00:00Z",
              read: false,
            },
          ],
          total: 1,
          unread: 1,
          next_offset: null,
        }),
    });
    renderApp("/notifications");
    const text = await screen.findByText("Electric Kettle is now Rs. 1,800, cheaper than before.");
    expect(text).toBeVisible();
    await userEvent.setup().click(text);
    await waitFor(() =>
      expect(requests.some((r) => new URL(r.url).pathname === "/api/v1/products/kettle")).toBe(
        true,
      ),
    );
  });
});
