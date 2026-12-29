import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it } from "vitest";

import { EMPTY_CART, json, mockApi, problem } from "./mockApi";
import { renderApp } from "./renderApp";

afterEach(() => {
  window.localStorage.clear();
  document.cookie = "tcn_csrf=; expires=Thu, 01 Jan 1970 00:00:00 GMT; path=/";
});

function offer(id: string, seller: string, price: number, fee: number, stock = 4) {
  return {
    id,
    seller_id: `s-${id}`,
    seller_name: seller,
    seller_verified: true,
    price_paisa: price,
    delivery_fee_paisa: fee,
    landed_price_paisa: price + fee,
    stock,
    cod_available: true,
    delivery_days_min: 2,
    delivery_days_max: 3,
  };
}

/** Terms for the one offer in the cart. */
const estimates = (district: string, { fee, cash }: { fee: number; cash: boolean }) => ({
  district,
  estimates: [
    {
      offer_id: "o1",
      zone: cash ? "city" : "remote",
      days_min: 5,
      days_max: 8,
      fee_paisa: fee,
      cod_available: cash,
    },
  ],
});

const DETAIL = {
  id: "p1",
  slug: "shoe-1",
  name_en: "Running Shoe 1",
  name_ne: "जुत्ता",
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
      offers: [offer("o1", "Patan Mart", 250000, 0), offer("o2", "Empty Pasal", 260000, 0, 0)],
    },
  ],
  price_history: [],
  lowest_in_30_days: false,
};

function item(overrides: Record<string, unknown> = {}) {
  return {
    id: "i1",
    offer_id: "o1",
    product_slug: "shoe-1",
    name_en: "Running Shoe 1",
    name_ne: null,
    image: null,
    variant_attributes: {},
    unit_price_paisa: 250000,
    quantity: 2,
    line_total_paisa: 500000,
    max_quantity: 4,
    cod_available: true,
    delivery_days_min: 2,
    delivery_days_max: 3,
    issue: null,
    ...overrides,
  };
}

function cartWith(items: ReturnType<typeof item>[], canCheckout = true) {
  const subtotal = items.reduce((sum, i) => sum + i.line_total_paisa, 0);
  return {
    groups: [
      {
        seller_id: "s-o1",
        seller_name: "Patan Mart",
        seller_verified: true,
        ships_from_district: "Lalitpur",
        items,
        subtotal_paisa: subtotal,
        delivery_fee_paisa: 10000,
      },
    ],
    item_count: items.reduce((sum, i) => sum + i.quantity, 0),
    subtotal_paisa: subtotal,
    delivery_fee_paisa: 10000,
    total_paisa: subtotal + 10000,
    can_checkout: canCheckout,
  };
}

const cartLink = () => screen.getByRole("link", { name: /^Cart,/ });

describe("header cart link", () => {
  it("shows how many items are in the cart", async () => {
    mockApi({ "GET /api/v1/cart": () => json(cartWith([item({ quantity: 3 })])) });

    renderApp("/");

    await waitFor(() => expect(cartLink()).toHaveAccessibleName("Cart, 3 items"));
    expect(cartLink()).toHaveAttribute("href", "/cart");
  });
});

/** A seller's row in the "Compare sellers" list (the buy box above it also names the best seller). */
async function offerRow(seller: string) {
  const list = await screen.findByRole("region", { name: /^Compare \d+ sellers$/ });
  return within(list).getByText(seller).closest("li") as HTMLElement;
}

describe("product page", () => {
  it("adds the best offer from the buy box under the price", async () => {
    const { requests } = mockApi({
      "GET /api/v1/products/shoe-1": () => json(DETAIL),
      "POST /api/v1/cart/items": () => json(cartWith([item({ quantity: 1 })]), 201),
    });
    const user = userEvent.setup();

    renderApp("/products/shoe-1");
    const buyBox = (await screen.findByText("Best offer from")).closest("div") as HTMLElement;
    expect(buyBox).toHaveTextContent("Patan Mart");
    expect(within(buyBox).getByRole("button", { name: "Buyer protection" })).toHaveAttribute(
      "type",
      "button",
    );
    await user.click(within(buyBox).getByRole("button", { name: "Add to cart" }));

    expect(await within(buyBox).findByText("Added to your cart.")).toBeInTheDocument();
    expect(within(buyBox).getByRole("link", { name: "View cart" })).toHaveAttribute(
      "href",
      "/cart",
    );
    const post = requests.find((r) => r.method === "POST" && r.url.endsWith("/cart/items"));
    expect(await post!.json()).toEqual({ offer_id: "o1", quantity: 1, buy_now: false });
  });

  it("adds an offer to the cart and updates the header", async () => {
    const { requests } = mockApi({
      "GET /api/v1/products/shoe-1": () => json(DETAIL),
      "POST /api/v1/cart/items": () => json(cartWith([item({ quantity: 1 })]), 201),
    });
    const user = userEvent.setup();

    renderApp("/products/shoe-1");
    const row = await offerRow("Patan Mart");
    await user.click(within(row).getByRole("button", { name: "Add to cart" }));

    expect(await within(row).findByText("Added to your cart.")).toBeInTheDocument();
    expect(within(row).getByRole("link", { name: "View cart" })).toHaveAttribute("href", "/cart");
    expect(cartLink()).toHaveAccessibleName("Cart, 1 item");
    const post = requests.find((r) => r.method === "POST" && r.url.endsWith("/cart/items"));
    expect(await post!.json()).toEqual({ offer_id: "o1", quantity: 1, buy_now: false });
  });

  it("cannot add an out-of-stock offer", async () => {
    mockApi({ "GET /api/v1/products/shoe-1": () => json(DETAIL) });

    renderApp("/products/shoe-1");
    const row = await offerRow("Empty Pasal");

    expect(within(row).getByRole("button", { name: "Add to cart" })).toBeDisabled();
  });

  it("explains a stock error from the server", async () => {
    mockApi({
      "GET /api/v1/products/shoe-1": () => json(DETAIL),
      "POST /api/v1/cart/items": () => problem(409, "insufficient_stock"),
    });
    const user = userEvent.setup();

    renderApp("/products/shoe-1");
    const row = await offerRow("Patan Mart");
    await user.click(within(row).getByRole("button", { name: "Add to cart" }));

    expect(await within(row).findByText("Not enough stock for that quantity.")).toBeInTheDocument();
  });

  it("reorders in-stock sellers by delivered cost for the chosen district", async () => {
    mockApi({
      "GET /api/v1/products/shoe-1": () =>
        json({
          ...DETAIL,
          variants: [
            {
              ...DETAIL.variants[0],
              offers: [offer("o1", "Patan Mart", 250000, 0), offer("o2", "Hill Shop", 260000, 0)],
            },
          ],
        }),
      "GET /api/v1/delivery/estimate": () =>
        json({
          district: "Kaski",
          estimates: ["o1", "o2"].map((offer_id, i) => ({
            offer_id,
            zone: "city",
            days_min: 2,
            days_max: 3,
            fee_paisa: i ? 0 : 25000,
            cod_available: true,
          })),
        }),
    });
    const user = userEvent.setup();
    renderApp("/products/shoe-1");
    const picker = await screen.findByRole("combobox", { name: "Deliver to" });
    await within(picker).findByRole("option", { name: "Kaski" });
    await user.selectOptions(picker, "Kaski");
    await waitFor(() =>
      expect(screen.getByText("Best price").closest("li")).toHaveTextContent("Hill Shop"),
    );
    expect(screen.getAllByText("Rs. 2,600")).toHaveLength(2); // the top price and the seller row
  });
  it("estimates delivery for the chosen district and remembers it", async () => {
    const { requests } = mockApi({
      "GET /api/v1/products/shoe-1": () => json(DETAIL),
      "GET /api/v1/delivery/estimate": () =>
        json({
          district: "Kaski",
          estimates: [
            {
              offer_id: "o1",
              zone: "city",
              days_min: 3,
              days_max: 4,
              fee_paisa: 5000,
              cod_available: true,
            },
          ],
        }),
    });
    const user = userEvent.setup();

    renderApp("/products/shoe-1");
    const picker = await screen.findByRole("combobox", { name: "Deliver to" });
    await waitFor(() => expect(within(picker).getByRole("option", { name: "Kaski" })).toBeTruthy());
    await user.selectOptions(picker, "Kaski");

    const row = await offerRow("Patan Mart");
    expect(
      await within(row).findByText("Delivery in 3–4 days · Rs. 50 delivery · Cash on delivery"),
    ).toBeInTheDocument();
    expect(within(row).getByText("Rs. 2,550")).toBeInTheDocument(); // price + area fee
    expect(screen.queryByText("Rs. 2,500", { selector: "span.money" })).toBeNull();
    expect(screen.getAllByText("Rs. 2,550")).toHaveLength(2); // the top price and the seller row
    const sent = new URL(requests.find((r) => r.url.includes("/delivery/estimate"))!.url);
    expect(sent.searchParams.get("district")).toBe("Kaski");
    expect(sent.searchParams.getAll("offer_id")).toEqual(["o1", "o2"]);
    expect(window.localStorage.getItem("cartmandu.deliveryDistrict")).toBe("Kaski");
  });
});

describe("cart page", () => {
  it("shows an empty cart", async () => {
    mockApi();

    renderApp("/cart");

    expect(await screen.findByText("Your cart is empty.")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Browse products" })).toHaveAttribute(
      "href",
      "/products",
    );
  });

  it("lists items by seller with totals", async () => {
    mockApi({ "GET /api/v1/cart": () => json(cartWith([item()])) });

    renderApp("/cart");

    const group = await screen.findByRole("region", { name: "Items from Patan Mart" });
    expect(within(group).getByText("Ships from Lalitpur")).toBeInTheDocument();
    expect(within(group).getByText("Rs. 100 delivery near the seller")).toBeInTheDocument();
    const summary = screen.getByRole("complementary", { name: "Order summary" });
    expect(within(summary).getByText("Rs. 5,100")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Proceed to checkout" })).toHaveAttribute(
      "href",
      "/checkout",
    );
  });

  it("asks what delivery costs in the chosen district, like the product page before it", async () => {
    window.localStorage.setItem("cartmandu.deliveryDistrict", "Dolpa");
    const { requests } = mockApi({
      "GET /api/v1/cart": () => json(cartWith([item()])),
      "GET /api/v1/delivery/estimate": () => json(estimates("Dolpa", { fee: 35000, cash: false })),
    });

    renderApp("/cart");

    const group = await screen.findByRole("region", { name: "Items from Patan Mart" });
    expect(
      await within(group).findByText(
        "Delivery in 5–8 days · Rs. 350 delivery · No cash on delivery",
      ),
    ).toBeVisible();
    const summary = screen.getByRole("complementary", { name: "Order summary" });
    expect(within(summary).getByText("Delivery to Dolpa").parentElement).toHaveTextContent(
      "Rs. 350",
    );
    expect(within(summary).getByText("Estimated total").parentElement).toHaveTextContent(
      "Rs. 5,350",
    );
    expect(screen.queryByText(/Cash on delivery/)).not.toBeInTheDocument();
    const sent = new URL(requests.find((r) => r.url.includes("/delivery/estimate"))!.url);
    expect(sent.searchParams.getAll("offer_id")).toEqual(["o1"]);
  });

  it("lets the district be changed, and the total follows", async () => {
    mockApi({
      "GET /api/v1/cart": () => json(cartWith([item()])),
      "GET /api/v1/delivery/estimate": (request) => {
        const district = new URL(request.url).searchParams.get("district")!;
        return json(estimates(district, { fee: district === "Kaski" ? 15000 : 5000, cash: true }));
      },
    });
    const user = userEvent.setup();
    renderApp("/cart");

    const summary = await screen.findByRole("complementary", { name: "Order summary" });
    expect(within(summary).getByText("Rs. 5,100")).toBeVisible();
    const picker = within(summary).getByRole("combobox", { name: "Deliver to" });
    await within(picker).findByRole("option", { name: "Kaski" });
    await user.selectOptions(picker, "Kaski");

    expect(await within(summary).findByText("Rs. 5,150")).toBeVisible();
    expect(within(summary).getByText("Cash on delivery")).toBeVisible();
    expect(window.localStorage.getItem("cartmandu.deliveryDistrict")).toBe("Kaski");
  });

  it("says that delivery is not known when the answer fails, and asks again", async () => {
    window.localStorage.setItem("cartmandu.deliveryDistrict", "Kaski");
    let broken = true;
    mockApi({
      "GET /api/v1/cart": () => json(cartWith([item()])),
      "GET /api/v1/delivery/estimate": () =>
        broken
          ? problem(500, "internal_error")
          : json(estimates("Kaski", { fee: 15000, cash: true })),
    });
    const user = userEvent.setup();
    renderApp("/cart");

    const summary = await screen.findByRole("complementary", { name: "Order summary" });
    expect(
      await within(summary).findByText("Days, fee and cash on delivery are not known yet."),
    ).toBeVisible();
    // The seller's own fee holds near them only: it must not pass for the one in Kaski.
    expect(within(summary).getByText("Rs. 5,100")).toHaveAttribute("aria-hidden", "true");
    expect(screen.queryByText(/cash on delivery$/i)).not.toBeInTheDocument();

    broken = false;
    await user.click(within(summary).getByRole("button", { name: "Try again" }));
    expect(await within(summary).findByText("Rs. 5,150")).toBeVisible();
    expect(within(summary).getByText("Rs. 5,150")).not.toHaveAttribute("aria-hidden");
  });

  it("names the size of an item", async () => {
    const shoe = item({ variant_attributes: { size: "EU 41" } });
    mockApi({ "GET /api/v1/cart": () => json(cartWith([shoe])) });

    renderApp("/cart");

    expect(await screen.findByText("Size: EU 41")).toBeVisible();
  });

  it("changes the quantity and removes items", async () => {
    const { requests } = mockApi({
      "GET /api/v1/cart": () => json(cartWith([item()])),
      "PATCH /api/v1/cart/items/i1": () =>
        json(cartWith([item({ quantity: 3, line_total_paisa: 750000 })])),
      "DELETE /api/v1/cart/items/i1": () => json(EMPTY_CART),
    });
    const user = userEvent.setup();

    renderApp("/cart");
    await user.selectOptions(await screen.findByLabelText("Qty"), "3");

    // The line total, the seller subtotal and the summary all update.
    expect(await screen.findAllByText("Rs. 7,500")).toHaveLength(3);
    const patch = requests.find((r) => r.method === "PATCH");
    expect(await patch!.json()).toEqual({ quantity: 3 });

    await user.click(screen.getByRole("button", { name: "Remove Running Shoe 1" }));
    expect(await screen.findByText("Your cart is empty.")).toBeInTheDocument();
  });

  it("puts a removed item back in the same quantity", async () => {
    let cart: object = cartWith([item()]);
    const { requests } = mockApi({
      "GET /api/v1/cart": () => json(cart),
      "DELETE /api/v1/cart/items/i1": () => json((cart = EMPTY_CART)),
      "POST /api/v1/cart/items": () => json((cart = cartWith([item({ id: "i2" })]))),
    });
    const user = userEvent.setup();
    renderApp("/cart");

    await user.click(await screen.findByRole("button", { name: "Remove Running Shoe 1" }));
    // The cart is empty now, and the way back is still there.
    expect(await screen.findByText("Your cart is empty.")).toBeInTheDocument();
    const notice = screen.getByRole("status", { name: "Removed from your cart" });
    expect(notice).toHaveTextContent("Running Shoe 1");
    expect(notice).toHaveFocus();
    await user.click(within(notice).getByRole("button", { name: "Undo" }));

    expect(await screen.findByRole("region", { name: "Items from Patan Mart" })).toBeVisible();
    const post = requests.find((r) => r.method === "POST" && r.url.endsWith("/cart/items"));
    expect(await post!.json()).toEqual({ offer_id: "o1", quantity: 2, buy_now: false });
    expect(screen.queryByRole("button", { name: "Undo" })).not.toBeInTheDocument();
  });

  it("puts an item back unticked when it was not ticked for checkout", async () => {
    const { requests } = mockApi({
      "GET /api/v1/cart": () => json(cartWith([item({ selected: false })])),
      "DELETE /api/v1/cart/items/i1": () => json(EMPTY_CART),
      "POST /api/v1/cart/items": () => json(cartWith([item({ id: "i2", selected: true })])),
      "PATCH /api/v1/cart/items/i2": () => json(cartWith([item({ id: "i2", selected: false })])),
    });
    const user = userEvent.setup();
    renderApp("/cart");

    await user.click(await screen.findByRole("button", { name: "Remove Running Shoe 1" }));
    await user.click(await screen.findByRole("button", { name: "Undo" }));

    const tick = await screen.findByRole("checkbox", {
      name: "Include Running Shoe 1 in checkout",
    });
    await waitFor(() => expect(tick).not.toBeChecked());
    const patch = requests.find((r) => r.method === "PATCH");
    expect(await patch!.json()).toEqual({ selected: false });
  });

  it("says why a removed item cannot come back, and can be closed", async () => {
    mockApi({
      "GET /api/v1/cart": () => json(cartWith([item()])),
      "DELETE /api/v1/cart/items/i1": () => json(EMPTY_CART),
      "POST /api/v1/cart/items": () => problem(409, "insufficient_stock"),
    });
    const user = userEvent.setup();
    renderApp("/cart");

    await user.click(await screen.findByRole("button", { name: "Remove Running Shoe 1" }));
    await user.click(await screen.findByRole("button", { name: "Undo" }));
    expect(await screen.findByRole("alert")).toHaveTextContent(/stock/i);

    await user.click(screen.getByRole("button", { name: "Close" }));
    expect(screen.queryByRole("button", { name: "Undo" })).not.toBeInTheDocument();
  });

  it("blocks checkout while an item has a problem", async () => {
    mockApi({
      "GET /api/v1/cart": () =>
        json(cartWith([item({ quantity: 3, max_quantity: 1, issue: "exceeds_stock" })], false)),
    });

    renderApp("/cart");

    expect(await screen.findByText("Only 1 left. Lower the quantity.")).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Proceed to checkout" })).not.toBeInTheDocument();
    expect(
      screen.getByText("Fix the items marked above to continue to checkout."),
    ).toBeInTheDocument();
    // Quantities above the stock cannot be picked.
    expect(screen.getByRole("option", { name: "2" })).toBeDisabled();
  });

  it("refreshes an expired session once and retries", async () => {
    document.cookie = "tcn_csrf=csrf-token-123; path=/";
    let calls = 0;
    mockApi({
      "GET /api/v1/auth/me": () => problem(401, "not_authenticated"),
      "GET /api/v1/cart": () =>
        ++calls === 1 ? problem(401, "not_authenticated") : json(cartWith([item()])),
      "POST /api/v1/auth/refresh": () =>
        json({
          id: "u1",
          email: "sita@example.com",
          full_name: "Sita",
          role: "buyer",
          is_guest: false,
          seller_profile: null,
        }),
    });

    renderApp("/cart");

    expect(
      await screen.findByRole("region", { name: "Items from Patan Mart" }),
    ).toBeInTheDocument();
    expect(calls).toBe(2);
  });

  it("falls back to a guest cart when the session cannot be refreshed", async () => {
    let calls = 0;
    const { requests } = mockApi({
      "GET /api/v1/cart": () =>
        ++calls === 1 ? problem(401, "not_authenticated") : json(EMPTY_CART),
      "POST /api/v1/auth/logout": () => json(null, 204),
    });

    renderApp("/cart");

    expect(await screen.findByText("Your cart is empty.")).toBeInTheDocument();
    expect(requests.some((r) => r.url.endsWith("/auth/logout"))).toBe(true);
  });
});
