import userEvent from "@testing-library/user-event";
import { screen, within } from "@testing-library/react";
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
    expect(cards[0]?.querySelector("strong")).toHaveTextContent("Rs. 700");
    expect(cards[0]?.querySelector("s")).toHaveTextContent("Rs. 1,000");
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
