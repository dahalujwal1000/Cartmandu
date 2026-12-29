import userEvent from "@testing-library/user-event";
import { screen, waitFor, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { json, mockApi } from "./mockApi";
import { renderApp } from "./renderApp";

/** Deals backed by price history (Nepal roadmap N8). */

const product = (n: number) => ({
  id: `p${n}`,
  slug: `product-${n}`,
  name_en: `Product ${n}`,
  name_ne: null,
  brand: null,
  category: { slug: "kitchen", name_en: "Kitchen", name_ne: null },
  best_price_paisa: 90_000,
  mrp_paisa: 300_000,
  offer_count: 1,
  in_stock: true,
  cod_available: true,
  image: null,
  rating_average: null,
  rating_count: 0,
});
const deal = (n: number, drop: number) => ({
  product: product(n),
  offer_id: `o${n}`,
  seller_name: "Patan Mart",
  price_paisa: 100_000 - drop * 1_000,
  delivery_fee_paisa: 5_000,
  usual_price_paisa: 100_000,
  drop_percent: drop,
});
const DEALS = { items: [deal(1, 30), deal(2, 10)], next_cursor: null };

describe("deals page", () => {
  it("shows each deal against its own usual price, biggest drop first", async () => {
    mockApi({ "GET /api/v1/deals": () => json(DEALS) });
    renderApp("/deals");

    expect(await screen.findByRole("heading", { level: 1, name: "Real deals" })).toBeVisible();
    await userEvent.setup().click(screen.getByText("How we check deals"));
    expect(
      screen.getByText(/at least 10% below its own usual price over the last 30 days/),
    ).toBeVisible();
    const cards = await within(screen.getByRole("main")).findAllByRole("listitem");
    expect(cards[0]).toHaveTextContent("Product 1");
    expect(cards[0]).toHaveTextContent("30% below usual");
    // The visible chip gives the saving in rupees, next to the price it explains.
    expect(cards[0]).toHaveTextContent("Save Rs. 300");
    // Like every other card: what the buyer pays, delivery included, and it says so.
    expect(cards[0]?.querySelector("strong")).toHaveTextContent("Rs. 750");
    expect(cards[0]?.querySelector("s")).toHaveTextContent("Rs. 1,050");
    expect(cards[0]).toHaveTextContent("with local delivery");
    expect(cards[0]).toHaveTextContent("Kitchen");
    expect(cards[0]).toHaveTextContent("Patan Mart");
    expect(cards[0]).not.toHaveTextContent("Rs. 900");
    expect(cards[1]).toHaveTextContent("10% below usual");
  });

  it("says so when nothing is a real deal today", async () => {
    mockApi();
    renderApp("/deals");

    expect(
      await screen.findByText(
        "No real deals right now. Prices are checked against their own history every day.",
      ),
    ).toBeVisible();
  });
});

/** A shop with these deals, these smaller drops and these products below their printed price. */
function shopWith(deals: number[], small: number[], printed: number[]) {
  const { requests } = mockApi({
    "GET /api/v1/deals": (req) =>
      json({
        items: new URL(req.url).searchParams.has("drop")
          ? small.map((n) => deal(n, 7))
          : deals.map((n) => deal(n, 20)),
        next_cursor: null,
      }),
    "GET /api/v1/products": () => json({ items: printed.map(product), next_cursor: null }),
  });
  renderApp("/deals");
  const asked = (path: string) =>
    requests
      .map((r) => new URL(r.url))
      .filter((url) => url.pathname === path)
      .map((url) => Object.fromEntries(url.searchParams));
  return { asked };
}
const cardsIn = (region: HTMLElement) =>
  within(region)
    .getAllByRole("heading", { level: 3 })
    .map((h) => h.textContent);

describe("the deals page on a day with few deals", () => {
  it("lists smaller price drops apart, for what they are", async () => {
    shopWith([1], [2, 3], []);

    const small = await screen.findByRole("region", { name: "Smaller price drops" });
    expect(cardsIn(small)).toEqual(["Product 2", "Product 3"]);
    expect(small).toHaveTextContent("5 to 9% below their own usual price over the last 30 days");
    expect(within(small).getAllByText("7% below usual")).toHaveLength(2);
  });

  it("goes on with things well below the printed price, and shows none twice", async () => {
    const { asked } = shopWith([1], [2], [2, 4, 1, 5]);

    const printed = await screen.findByRole("region", { name: "Well below the printed price" });
    await waitFor(() => expect(cardsIn(printed)).toEqual(["Product 4", "Product 5"]));
    expect(printed).toHaveTextContent("we don’t call these deals");
    expect(asked("/api/v1/products")).toEqual([
      { min_discount: "10", sort: "discount", limit: "24" },
    ]);
  });

  it("stops after the deals when there are plenty", async () => {
    const { asked } = shopWith([1, 2, 3, 4, 5], [6, 7, 8], [9]);

    await screen.findByRole("region", { name: "Smaller price drops" });
    expect(screen.queryByRole("region", { name: "Well below the printed price" })).toBeNull();
    expect(asked("/api/v1/products")).toEqual([]);
  });

  it("keeps the chosen category and order in every list", async () => {
    const { asked } = shopWith([], [], [4]);
    const user = userEvent.setup();
    await user.selectOptions(await screen.findByLabelText("Sort by"), "price_asc");

    await waitFor(() =>
      expect(asked("/api/v1/products").at(-1)).toMatchObject({ sort: "price_asc" }),
    );
    expect(asked("/api/v1/deals").at(-1)).toMatchObject({ sort: "price_asc" });
  });
});

describe("deals on the home page", () => {
  it("shows a Real deals section that links to all deals", async () => {
    mockApi({ "GET /api/v1/deals": () => json(DEALS) });
    renderApp("/");

    const section = await screen.findByRole("region", { name: "Real deals" });
    expect(within(section).getByText("Product 1")).toBeVisible();
    expect(within(section).getByRole("link", { name: "View all" })).toHaveAttribute(
      "href",
      "/deals",
    );
    expect(within(section).queryByText("Sponsored")).toBeNull();
  });

  it("leaves the section out when there are no deals", async () => {
    mockApi();
    renderApp("/");

    await screen.findByRole("heading", { level: 2, name: /New arrivals/ });
    expect(screen.queryByRole("region", { name: "Real deals" })).toBeNull();
  });

  it("links to deals from the header category row", async () => {
    mockApi();
    renderApp("/");

    const nav = await screen.findByRole("navigation", { name: "Categories" });
    expect(within(nav).getByRole("link", { name: "Deals" })).toHaveAttribute("href", "/deals");
  });
});
