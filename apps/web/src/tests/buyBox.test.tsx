import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { json, mockApi, problem } from "./mockApi";
import { renderApp } from "./renderApp";
import { windowOf } from "./windowOf";

afterEach(() => vi.unstubAllGlobals());

const OFFER = {
  id: "o1",
  seller_id: "s1",
  seller_name: "Patan Mart",
  seller_verified: true,
  price_paisa: 250000,
  delivery_fee_paisa: 10000,
  landed_price_paisa: 260000,
  stock: 4,
  cod_available: true,
  delivery_days_min: 2,
  delivery_days_max: 3,
};

function product(offer: Record<string, unknown> = {}) {
  return {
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
    variants: [{ id: "v1", sku: "SKU-1", attributes: {}, offers: [{ ...OFFER, ...offer }] }],
    price_history: [],
    lowest_in_30_days: false,
  };
}

function line(offer_id: string, quantity: number, selected = true) {
  return {
    id: `line-${offer_id}`,
    offer_id,
    product_slug: offer_id,
    name_en: offer_id,
    name_ne: null,
    image: null,
    variant_attributes: {},
    unit_price_paisa: 250000,
    quantity,
    line_total_paisa: 250000 * quantity,
    max_quantity: 4,
    cod_available: true,
    delivery_days_min: 2,
    delivery_days_max: 3,
    issue: null,
    selected,
  };
}

function cart(items: ReturnType<typeof line>[]) {
  return {
    groups: [
      {
        seller_id: "s1",
        seller_name: "Patan Mart",
        seller_verified: true,
        ships_from_district: "Lalitpur",
        items,
        subtotal_paisa: 250000,
        delivery_fee_paisa: 10000,
      },
    ],
    item_count: items.reduce((sum, i) => sum + i.quantity, 0),
    subtotal_paisa: 250000,
    delivery_fee_paisa: 10000,
    total_paisa: 260000,
    can_checkout: true,
  };
}

async function buyBox() {
  return (await screen.findByText("Best offer from")).closest("div") as HTMLElement;
}

async function sentBody(requests: Request[]) {
  const post = requests.find((r) => r.method === "POST" && r.url.endsWith("/cart/items"));
  if (!post) throw new Error("nothing was sent to the cart");
  return (await post.json()) as unknown;
}

describe("buy box", () => {
  it("takes only this item to checkout with Buy now, whatever is in the cart", async () => {
    const { requests } = mockApi({
      "GET /api/v1/products/shoe-1": () => json(product()),
      "GET /api/v1/cart": () => json(cart([line("other", 2)])),
      "POST /api/v1/cart/items": () => json(cart([line("other", 2, false), line("o1", 3)]), 201),
    });
    const user = userEvent.setup();
    const view = renderApp("/products/shoe-1");
    const box = await buyBox();

    await user.selectOptions(within(box).getByRole("combobox", { name: "Quantity" }), "3");
    await user.click(within(box).getByRole("button", { name: "Buy now" }));

    await waitFor(() => expect(view.router.state.location.pathname).toBe("/checkout"));
    expect(await sentBody(requests)).toEqual({ offer_id: "o1", quantity: 3, buy_now: true });
  });

  it("stays on the page and says why when Buy now is refused", async () => {
    mockApi({
      "GET /api/v1/products/shoe-1": () => json(product()),
      "POST /api/v1/cart/items": () => problem(409, "insufficient_stock"),
    });
    const user = userEvent.setup();
    const view = renderApp("/products/shoe-1");
    const box = await buyBox();

    await user.click(within(box).getByRole("button", { name: "Buy now" }));

    expect(await within(box).findByText("Not enough stock for that quantity.")).toBeInTheDocument();
    expect(view.router.state.location.pathname).toBe("/products/shoe-1");
  });

  it("adds the chosen quantity, says how many are in the cart and keeps both buttons", async () => {
    const { requests } = mockApi({
      "GET /api/v1/products/shoe-1": () => json(product()),
      "POST /api/v1/cart/items": () => json(cart([line("o1", 3)]), 201),
    });
    const user = userEvent.setup();
    renderApp("/products/shoe-1");
    const box = await buyBox();

    await user.selectOptions(within(box).getByRole("combobox", { name: "Quantity" }), "2");
    await user.click(within(box).getByRole("button", { name: "Add to cart" }));

    expect(
      await within(box).findByText("Added. You have 3 of these in your cart."),
    ).toBeInTheDocument();
    expect(within(box).getByRole("link", { name: "View cart" })).toHaveAttribute("href", "/cart");
    expect(within(box).getByRole("button", { name: "Add to cart" })).toBeEnabled();
    expect(within(box).getByRole("button", { name: "Buy now" })).toBeEnabled();
    expect(await sentBody(requests)).toEqual({ offer_id: "o1", quantity: 2, buy_now: false });
  });

  it("offers no more than the stock, and ten at most", async () => {
    mockApi({ "GET /api/v1/products/shoe-1": () => json(product({ stock: 3 })) });
    const few = renderApp("/products/shoe-1");
    const choices = async () =>
      within(within(await buyBox()).getByRole("combobox", { name: "Quantity" })).getAllByRole(
        "option",
      );
    expect(await choices()).toHaveLength(3);
    few.unmount();

    mockApi({ "GET /api/v1/products/shoe-1": () => json(product({ stock: 50 })) });
    renderApp("/products/shoe-1");
    expect(await choices()).toHaveLength(10);
  });

  it("says so when the quantity is more than the sale has left", async () => {
    const sale = { slug: "dashain", name_en: "Dashain", name_ne: null, units_left: 2 };
    mockApi({
      "GET /api/v1/products/shoe-1": () =>
        json(
          product({
            sale: { ...sale, ends_at: new Date(Date.now() + 3_600_000).toISOString() },
            sale_price_paisa: 200000,
          }),
        ),
    });
    const user = userEvent.setup();
    renderApp("/products/shoe-1");
    const box = await buyBox();
    const usual = "3 is more than the sale has left, so each one costs Rs. 2,500.";
    expect(within(box).queryByText(usual)).toBeNull();

    await user.selectOptions(within(box).getByRole("combobox", { name: "Quantity" }), "3");

    expect(within(box).getByText(usual)).toBeInTheDocument();
  });

  describe("on a phone", () => {
    beforeEach(() => void windowOf(360));

    it("keeps Buy now and Add to cart together in the bar at the bottom", async () => {
      mockApi({ "GET /api/v1/products/shoe-1": () => json(product()) });
      renderApp("/products/shoe-1");
      const box = within(await buyBox());
      const bar = box.getByRole("button", { name: "Add to cart" }).closest(".page-actions");
      expect(bar).not.toBeNull();
      expect(box.getAllByRole("button", { name: "Buy now" })).toHaveLength(1);
      expect(bar).toContainElement(box.getByRole("button", { name: "Buy now" }));
    });

    it("has no bar when nothing is left", async () => {
      mockApi({ "GET /api/v1/products/shoe-1": () => json(product({ stock: 0 })) });
      renderApp("/products/shoe-1");
      await screen.findByRole("heading", { level: 1 });
      expect(document.querySelector(".page-actions")).toBeNull();
    });

    it("shows the total beside the quantity once there are several pieces", async () => {
      mockApi({ "GET /api/v1/products/shoe-1": () => json(product()) });
      const user = userEvent.setup();
      renderApp("/products/shoe-1");
      const box = await buyBox();
      expect(within(box).queryByText("Estimated total")).toBeNull();

      const quantity = within(box).getByRole("combobox", { name: "Quantity" });
      await user.selectOptions(quantity, "3");

      // three at Rs. 2,500 and one delivery of Rs. 100
      const total = within(box).getByText("Rs. 7,600");
      expect(total.closest(".page-actions")).toBeNull();
      expect(total.parentElement).toHaveTextContent("Rs. 7,600 Estimated total");
    });
  });
});
