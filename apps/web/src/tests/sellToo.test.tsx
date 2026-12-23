import { act, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it } from "vitest";

import { json, mockApi, problem } from "./mockApi";
import { renderApp } from "./renderApp";

/** A seller sells a product that another shop added: from its page, or found in the panel. */

afterEach(() => {
  document.cookie = "tcn_csrf=; expires=Thu, 01 Jan 1970 00:00:00 GMT; path=/";
});

const SELLER = {
  id: "me",
  email: "sb@example.com",
  full_name: "Bina Seller",
  role: "seller",
  is_guest: false,
  seller_profile: { business_name: "Bina Pasal", verification_status: "verified" },
};
const offer = (seller: string, price: number, id = `${seller}-${price}`) => ({
  id,
  seller_id: seller,
  seller_name: seller === "me" ? "Bina Pasal" : "Patan Mart",
  seller_slug: seller === "me" ? "bina-pasal" : "patan-mart",
  seller_verified: true,
  price_paisa: price,
  delivery_fee_paisa: 10000,
  landed_price_paisa: price + 10000,
  stock: 4,
  cod_available: true,
  delivery_days_min: 2,
  delivery_days_max: 3,
});
const variant = (id: string, attributes: object, offers: object[]) => ({
  id,
  sku: id.toUpperCase(),
  attributes,
  offers,
});
const product = (more: object = {}) => ({
  id: "p1",
  slug: "kettle",
  name_en: "Electric Kettle",
  name_ne: null,
  brand: "Himali",
  description: null,
  category: { slug: "home-kitchen", name_en: "Kitchen", name_ne: null },
  parent_category: null,
  mrp_paisa: 250000,
  best_price_paisa: 200000,
  is_local_product: false,
  images: [],
  variants: [variant("k", {}, [offer("other", 200000)])],
  price_history: [],
  lowest_in_30_days: false,
  ...more,
});
const SHOE = product({
  slug: "shoe",
  name_en: "Walking shoe",
  mrp_paisa: null,
  variants: ["EU 40", "EU 41", "EU 42"].map((size, i) =>
    variant(`s${i}`, { size }, [offer("other", 100000), ...(i === 1 ? [offer("me", 90000)] : [])]),
  ),
});

function asSeller(routes: Parameters<typeof mockApi>[0] = {}, user: object = SELLER) {
  document.cookie = "tcn_csrf=csrf-token-123; path=/";
  return mockApi({
    "GET /api/v1/auth/me": () => json(user),
    "GET /api/v1/seller/dashboard": () => json({ restock_alerts: 0 }),
    "GET /api/v1/seller/products": () =>
      json({ items: [], total: 0, counts: { all: 0, low_stock: 0, hidden: 0 }, next_offset: null }),
    "GET /api/v1/products/kettle": () => json(product()),
    "GET /api/v1/products/shoe": () => json(SHOE),
    "GET /api/v1/products/kettle/reviews": () =>
      json({ items: [], total: 0, average: null, histogram: {}, next_offset: null }),
    "GET /api/v1/products/shoe/reviews": () =>
      json({ items: [], total: 0, average: null, histogram: {}, next_offset: null }),
    ...routes,
  });
}
const posted = (requests: Request[]) =>
  requests.find((r) => r.method === "POST" && r.url.endsWith("/offers"));

describe("the page of a product, for a seller", () => {
  it("offers to sell it too, instead of a cart that sellers do not have", async () => {
    asSeller();
    renderApp("/products/kettle");

    expect(await screen.findByRole("link", { name: "Sell this too" })).toHaveAttribute(
      "href",
      "/seller/products/sell/kettle",
    );
    expect(screen.queryByRole("button", { name: /Add to cart|Buy now/ })).not.toBeInTheDocument();
  });

  it("leads to their own listing when they sell it already", async () => {
    asSeller({
      "GET /api/v1/products/kettle": () =>
        json(product({ variants: [variant("k", {}, [offer("me", 190000)])] })),
    });
    renderApp("/products/kettle");

    expect(await screen.findByRole("link", { name: "Change my listing" })).toHaveAttribute(
      "href",
      "/seller/products?q=Electric%20Kettle",
    );
    expect(screen.queryByRole("link", { name: "Sell this too" })).not.toBeInTheDocument();
  });

  it("offers neither to an admin", async () => {
    asSeller({}, { ...SELLER, role: "admin", seller_profile: null });
    renderApp("/products/kettle");

    await screen.findByRole("heading", { level: 1, name: "Electric Kettle" });
    await waitFor(() =>
      expect(screen.queryByRole("button", { name: /Add to cart|Buy now/ })).not.toBeInTheDocument(),
    );
    expect(screen.queryByRole("link", { name: "Sell this too" })).not.toBeInTheDocument();
  });
});

describe("selling a product that the shop already has", () => {
  it("finds it in the panel", async () => {
    asSeller({
      "GET /api/v1/categories": () => json([]),
      "GET /api/v1/products": () =>
        json({
          items: [
            {
              id: "p1",
              slug: "kettle",
              name_en: "Electric Kettle",
              name_ne: null,
              category: { slug: "home-kitchen", name_en: "Kitchen", name_ne: null },
              image: null,
              best_price_paisa: 200000,
              mrp_paisa: 250000,
              offer_count: 2,
              in_stock: true,
              cod_available: true,
              is_local_product: false,
              rating_average: null,
              rating_count: 0,
            },
          ],
          next_cursor: null,
        }),
    });
    const user = userEvent.setup();
    const { router } = renderApp("/seller/products/new");

    await user.click(await screen.findByRole("button", { name: "Find an existing product" }));
    await user.type(screen.getByRole("searchbox", { name: "Find an existing product" }), "kettle");
    await user.click(screen.getByRole("button", { name: "Search" }));

    const row = (await screen.findByText("Electric Kettle")).closest("li")!;
    expect(within(row).getByText("From Rs. 2,000 with delivery · 2 sellers")).toBeVisible();
    await user.click(within(row).getByRole("link", { name: /^Electric Kettle .*Sell this too$/ }));
    expect(await screen.findByRole("heading", { name: "Sell this too" })).toBeVisible();

    await act(() => router.navigate(-1)); // to what they searched for, not to an empty form
    expect(await screen.findByText("From Rs. 2,000 with delivery · 2 sellers")).toBeVisible();
    expect(screen.getByRole("searchbox", { name: "Find an existing product" })).toHaveValue(
      "kettle",
    );
  });

  it("asks only for the seller's own price, stock and delivery", async () => {
    const { requests } = asSeller({
      "POST /api/v1/seller/products/kettle/offers": () =>
        json([{ name_en: "Electric Kettle" }], 201),
    });
    const user = userEvent.setup();
    renderApp("/seller/products/sell/kettle");

    expect(await screen.findByText("Cheapest now: Rs. 2,000 + Rs. 100 delivery")).toBeVisible();
    expect(screen.getByText("MRP Rs. 2,500: the price cannot be higher.")).toBeVisible();
    await user.type(screen.getByLabelText("Price (Rs)"), "1950");
    await user.type(screen.getByLabelText("Stock"), "6");
    await user.click(screen.getByRole("button", { name: "Put on sale" }));

    expect(await screen.findByText("Electric Kettle is on sale now.")).toBeVisible();
    expect(await posted(requests)!.json()).toEqual({
      price_paisa: 195000,
      stock: 6,
      delivery_fee_paisa: 0,
      delivery_days_min: 2,
      delivery_days_max: 4,
      cod_available: true,
    });
  });

  it("asks for the stock of each size that the seller does not sell yet", async () => {
    const { requests } = asSeller({
      "POST /api/v1/seller/products/shoe/offers": () => json([{ name_en: "Walking shoe" }], 201),
    });
    const user = userEvent.setup();
    renderApp("/seller/products/sell/shoe");

    // Another size usually costs the same: the form starts with the seller's own terms.
    expect(await screen.findByLabelText("Price (Rs)")).toHaveValue("900");
    expect(screen.getByText("You sell size EU 41.")).toBeVisible();
    expect(screen.queryByLabelText("EU 41")).not.toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Put on sale" }));
    expect(screen.getByRole("alert")).toHaveTextContent("Fill in the stock of at least one size.");
    await user.type(screen.getByLabelText("EU 42"), "3");
    await user.click(screen.getByRole("button", { name: "Put on sale" }));

    expect(await screen.findByText("Walking shoe is on sale now.")).toBeVisible();
    expect(await posted(requests)!.json()).toMatchObject({
      price_paisa: 90000,
      sizes: [{ size: "EU 42", stock: 3 }],
    });
  });

  it("refuses a price above the MRP before sending it", async () => {
    const { requests } = asSeller();
    const user = userEvent.setup();
    renderApp("/seller/products/sell/kettle");

    await user.type(await screen.findByLabelText("Price (Rs)"), "2600");
    await user.type(screen.getByLabelText("Stock"), "6");
    await user.click(screen.getByRole("button", { name: "Put on sale" }));

    expect(screen.getByLabelText("Price (Rs)")).toBeInvalid();
    expect(posted(requests)).toBeUndefined();
  });

  it("says where the listing is when the seller has hidden it", async () => {
    asSeller({
      "POST /api/v1/seller/products/kettle/offers": () => problem(409, "already_selling"),
    });
    const user = userEvent.setup();
    renderApp("/seller/products/sell/kettle");

    await user.type(await screen.findByLabelText("Price (Rs)"), "1950");
    await user.type(screen.getByLabelText("Stock"), "6");
    await user.click(screen.getByRole("button", { name: "Put on sale" }));

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "You already sell this product. It may be hidden.",
    );
    expect(screen.getByRole("link", { name: "Change my listing" })).toHaveAttribute(
      "href",
      "/seller/products?q=Electric%20Kettle",
    );
  });
});
