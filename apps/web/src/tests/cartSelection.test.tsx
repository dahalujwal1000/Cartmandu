import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";

import { json, mockApi } from "./mockApi";
import { renderApp } from "./renderApp";

/** Choose cart items, and save for later (Nepal roadmap N11). */

function line(id: string, name: string, price: number, selected = true) {
  return {
    id,
    offer_id: `o-${id}`,
    product_slug: `p-${id}`,
    name_en: name,
    name_ne: null,
    image: null,
    variant_attributes: {},
    unit_price_paisa: price,
    quantity: 1,
    line_total_paisa: price,
    max_quantity: 4,
    cod_available: true,
    delivery_days_min: 2,
    delivery_days_max: 3,
    issue: null,
    selected,
  };
}

const SAVED = {
  id: "s1",
  offer_id: "o-i2",
  product_slug: "p-i2",
  name_en: "Pashmina Shawl",
  name_ne: null,
  image: null,
  variant_attributes: {},
  unit_price_paisa: 500_000,
  quantity: 2,
  available: true,
};

function cart(items: ReturnType<typeof line>[], saved: (typeof SAVED)[] = []) {
  const ticked = items.filter((i) => i.selected);
  const subtotal = ticked.reduce((sum, i) => sum + i.line_total_paisa, 0);
  return {
    groups: items.length
      ? [
          {
            seller_id: "s1",
            seller_name: "Patan Mart",
            seller_verified: true,
            ships_from_district: "Lalitpur",
            items,
            subtotal_paisa: subtotal,
            delivery_fee_paisa: ticked.length ? 10_000 : 0,
          },
        ]
      : [],
    item_count: items.reduce((sum, i) => sum + i.quantity, 0),
    subtotal_paisa: subtotal,
    delivery_fee_paisa: ticked.length ? 10_000 : 0,
    total_paisa: subtotal + (ticked.length ? 10_000 : 0),
    can_checkout: ticked.length > 0,
    saved,
  };
}

const KETTLE = line("i1", "Electric Kettle", 200_000);
const SHAWL = line("i2", "Pashmina Shawl", 500_000);

describe("choosing cart items", () => {
  it("unticks a line, and the total counts ticked lines only", async () => {
    const { requests } = mockApi({
      "GET /api/v1/cart": () => json(cart([KETTLE, SHAWL])),
      "PATCH /api/v1/cart/items/i2": () => json(cart([KETTLE, { ...SHAWL, selected: false }])),
    });
    const user = userEvent.setup();
    renderApp("/cart");

    const box = await screen.findByRole("checkbox", { name: "Include Pashmina Shawl in checkout" });
    expect(box.closest("label")).toHaveClass("size-11"); // a finger's target, not the box's 20 px
    expect(box).toBeChecked();
    await user.click(box);

    await waitFor(() => expect(requests.some((r) => r.method === "PATCH")).toBe(true));
    expect(await requests.find((r) => r.method === "PATCH")!.json()).toEqual({ selected: false });
    const summary = screen.getByRole("complementary", { name: "Order summary" });
    await waitFor(() => expect(within(summary).getByText("Rs. 2,100")).toBeVisible());
    expect(
      screen.getByRole("checkbox", { name: "Include Pashmina Shawl in checkout" }),
    ).not.toBeChecked();
    expect(within(summary).getByRole("link", { name: "Proceed to checkout" })).toBeVisible();
  });

  it("asks for at least one ticked line before checkout", async () => {
    mockApi({
      "GET /api/v1/cart": () => json(cart([{ ...KETTLE, selected: false }])),
    });
    renderApp("/cart");

    const summary = await screen.findByRole("complementary", { name: "Order summary" });
    expect(await within(summary).findByText("Tick at least one item to check out.")).toBeVisible();
    expect(within(summary).queryByRole("link", { name: "Proceed to checkout" })).toBeNull();
  });

  it("ticks every line with select all", async () => {
    const { requests } = mockApi({
      "GET /api/v1/cart": () =>
        json(
          cart([
            { ...KETTLE, selected: false },
            { ...SHAWL, selected: false },
          ]),
        ),
      "PATCH /api/v1/cart/items/i1": () => json(cart([KETTLE, { ...SHAWL, selected: false }])),
      "PATCH /api/v1/cart/items/i2": () => json(cart([KETTLE, SHAWL])),
    });
    const user = userEvent.setup();
    renderApp("/cart");

    await user.click(await screen.findByRole("checkbox", { name: "Select all (2)" }));

    await waitFor(() =>
      expect(requests.filter((r) => r.method === "PATCH").map((r) => r.url)).toHaveLength(2),
    );
  });
});

describe("save for later", () => {
  it("saves a line, then moves it back to the cart", async () => {
    const { requests } = mockApi({
      "GET /api/v1/cart": () => json(cart([KETTLE, SHAWL])),
      "POST /api/v1/cart/items/i2/save": () => json(cart([KETTLE], [SAVED])),
      "POST /api/v1/cart/saved/s1/move-to-cart": () =>
        json(cart([KETTLE, { ...SHAWL, quantity: 2, line_total_paisa: 1_000_000 }])),
    });
    const user = userEvent.setup();
    renderApp("/cart");

    await user.click(await screen.findByRole("button", { name: "Save for later: Pashmina Shawl" }));

    const saved = await screen.findByRole("region", { name: "Saved for later (1)" });
    expect(within(saved).getByText("Pashmina Shawl")).toBeVisible();
    expect(within(saved).getByText(/Qty 2/)).toBeVisible();
    await user.click(within(saved).getByRole("button", { name: "Move to cart: Pashmina Shawl" }));

    await waitFor(() =>
      expect(requests.some((r) => r.url.endsWith("/cart/saved/s1/move-to-cart"))).toBe(true),
    );
    await waitFor(() =>
      expect(screen.queryByRole("region", { name: /Saved for later/ })).toBeNull(),
    );
  });

  it("shows saved lines even when the cart itself is empty", async () => {
    const { requests } = mockApi({ "GET /api/v1/cart": () => json(cart([], [SAVED])) });
    renderApp("/cart");

    expect(await screen.findByRole("region", { name: "Saved for later (1)" })).toBeVisible();
    expect(screen.getByText("Your cart is empty.")).toBeVisible();
    // The saved lines are what to go on with; other products would only push them aside.
    expect(requests.some((r) => r.url.includes("/recommendations"))).toBe(false);
  });
});
