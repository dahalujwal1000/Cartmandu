import { act, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";

import { EMPTY_CART, json, mockApi } from "./mockApi";
import { network } from "./network";
import { renderApp } from "./renderApp";

const NOTE = "No internet. We continue when it is back.";

/** Without a network nothing answers, except a shop that runs on this very computer. */
const NOTHING_ANSWERS = { "GET /api/v1/health": () => Promise.reject(new TypeError("offline")) };

const PRODUCT = {
  id: "p1",
  slug: "shoe-1",
  name_en: "Running Shoe 1",
  name_ne: null,
  brand: null,
  description: null,
  category: { slug: "footwear", name_en: "Footwear", name_ne: null },
  parent_category: null,
  mrp_paisa: null,
  best_price_paisa: 250000,
  is_local_product: false,
  images: [],
  variants: [
    {
      id: "v1",
      sku: "SKU-1",
      attributes: {},
      offers: [
        {
          id: "o1",
          seller_id: "s1",
          seller_name: "Patan Mart",
          seller_verified: true,
          price_paisa: 250000,
          delivery_fee_paisa: 0,
          landed_price_paisa: 250000,
          stock: 4,
          cod_available: true,
          delivery_days_min: 2,
          delivery_days_max: 3,
        },
      ],
    },
  ],
  price_history: [],
  lowest_in_30_days: false,
};

describe("without a connection", () => {
  afterEach(() => network(true));

  it("says so under the header until it is back", async () => {
    mockApi(NOTHING_ANSWERS);
    renderApp("/products");
    const header = await screen.findByRole("banner");
    expect(within(header).queryByText(NOTE)).not.toBeInTheDocument();

    network(false);
    expect(await within(header).findByText(NOTE)).toBeVisible();

    network(true);
    await waitFor(() => expect(within(header).queryByText(NOTE)).not.toBeInTheDocument());
  });

  it("sends what was pressed meanwhile once it is back", async () => {
    const { requests } = mockApi({
      ...NOTHING_ANSWERS,
      "GET /api/v1/products/shoe-1": () => json(PRODUCT),
      "POST /api/v1/cart/items": () => json({ ...EMPTY_CART, item_count: 1 }, 201),
    });
    renderApp("/products/shoe-1");
    const [add] = await screen.findAllByRole("button", { name: "Add to cart" });
    network(false);
    await screen.findByText(NOTE);

    await userEvent.click(add!);

    const sent = () => requests.filter((r) => r.method === "POST" && r.url.endsWith("/items"));
    expect(sent()).toHaveLength(0);
    network(true);
    await waitFor(() => expect(sent()).toHaveLength(1));
  });

  it("says so too when the app opens without one, and then fills the page", async () => {
    vi.spyOn(navigator, "onLine", "get").mockReturnValue(false);
    let there = false;
    mockApi({
      ...NOTHING_ANSWERS,
      "GET /api/v1/products/shoe-1": () =>
        there ? json(PRODUCT) : Promise.reject(new TypeError("offline")),
    });
    renderApp("/products/shoe-1");
    expect(await screen.findByText(NOTE)).toBeVisible();

    there = true;
    network(true);

    expect(await screen.findByRole("heading", { name: "Running Shoe 1" })).toBeVisible();
  });

  it("goes on as usual when the shop runs on this very computer", async () => {
    const { requests } = mockApi({ "GET /api/v1/products/shoe-1": () => json(PRODUCT) });
    const { router } = renderApp("/products");
    await screen.findByRole("banner");

    network(false);
    await waitFor(() => expect(requests.some((r) => r.url.endsWith("/health"))).toBe(true));
    await act(() => router.navigate("/products/shoe-1"));

    expect(await screen.findByRole("heading", { name: "Running Shoe 1" })).toBeVisible();
    expect(screen.queryByText(NOTE)).not.toBeInTheDocument();
  });
});
