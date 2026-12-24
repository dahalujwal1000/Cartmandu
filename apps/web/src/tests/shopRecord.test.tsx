import { screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it } from "vitest";

import i18n from "../i18n";
import { json, mockApi } from "./mockApi";
import { renderApp } from "./renderApp";

const RECORD = { orders: 48, good: 45, late: 2, cancelled: 1, returned: 0, poorly_rated: 0 };
const NO_ORDERS = { orders: 0, good: 0, late: 0, cancelled: 0, returned: 0, poorly_rated: 0 };

const SHOP = {
  seller_id: "s1",
  slug: "patan-mart",
  name: "Patan Mart",
  verified: true,
  member_since: "2026-01-15T00:00:00Z",
  ships_from_district: "Lalitpur",
  rating_average: 4.5,
  rating_count: 12,
  orders_completed: 230,
  record: RECORD as object | null,
  record_from: 10,
};

function openShop(changes: Partial<typeof SHOP> = {}) {
  mockApi({
    "GET /api/v1/shops/patan-mart": () => json({ ...SHOP, ...changes }),
    "GET /api/v1/products": () => json({ items: [], next_cursor: null }),
  });
  renderApp("/shops/patan-mart");
  return screen.findByRole("region", { name: "How recent orders went" });
}

afterEach(async () => {
  document.cookie = "tcn_csrf=; expires=Thu, 01 Jan 1970 00:00:00 GMT; path=/";
  await i18n.changeLanguage("en");
});

describe("a shop's record on its page", () => {
  it("is one number, with the reasons why the other orders did not go well", async () => {
    const record = await openShop();

    expect(record).toHaveTextContent("93% of 48 orders went well");
    expect(
      within(record)
        .getAllByRole("listitem")
        .map((li) => li.textContent),
    ).toEqual(["2 came late", "1 was cancelled by the shop or not sent in time"]);
  });

  it("explains what counts and what does not", async () => {
    const record = await openShop();

    await userEvent.click(within(record).getByText("How this is counted"));

    expect(record).toHaveTextContent("the orders of the last 90 days that have ended");
    expect(record).toHaveTextContent("refused at the door although nothing was wrong do not count");
  });

  it("never turns a small number into a record", async () => {
    const record = await openShop({ record: null, orders_completed: 3 });

    expect(record).toHaveTextContent("Too few orders to tell yet.");
    expect(record).toHaveTextContent("appears once 10 orders have ended");
    expect(record).not.toHaveTextContent("%");
  });

  it("rounds down, so 100% means every order", async () => {
    const record = await openShop({
      record: { ...NO_ORDERS, orders: 200, good: 199, returned: 1 },
    });

    expect(record).toHaveTextContent("99% of 200 orders went well");
    expect(record).toHaveTextContent("1 was paid back after a return or a problem");
  });

  it("is written in Nepali with Nepali digits", async () => {
    await i18n.changeLanguage("ne");
    mockApi({
      "GET /api/v1/shops/patan-mart": () => json(SHOP),
      "GET /api/v1/products": () => json({ items: [], next_cursor: null }),
    });
    renderApp("/shops/patan-mart");

    expect(await screen.findByText("४८ अर्डरमध्ये ९३% राम्रोसँग पूरा भए")).toBeVisible();
    expect(screen.getByText("२ ढिलो पुगे")).toBeVisible();
  });
});

const OFFER = {
  id: "o1",
  seller_id: "s1",
  seller_slug: "patan-mart",
  seller_name: "Patan Mart",
  seller_verified: true,
  seller_record: { orders: 48, good: 45 } as object | null,
  price_paisa: 250000,
  delivery_fee_paisa: 10000,
  landed_price_paisa: 260000,
  stock: 4,
  cod_available: true,
  delivery_days_min: 2,
  delivery_days_max: 3,
};
const OTHER = {
  ...OFFER,
  id: "o2",
  seller_id: "s2",
  seller_slug: "dharan-style",
  seller_name: "Dharan Style",
  seller_record: null,
  price_paisa: 270000,
  landed_price_paisa: 280000,
};

function openProduct(...offers: object[]) {
  mockApi({
    "GET /api/v1/products/shoe-1": () =>
      json({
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
        variants: [{ id: "v1", sku: "SKU-1", attributes: {}, offers }],
        price_history: [],
        lowest_in_30_days: false,
      }),
  });
  renderApp("/products/shoe-1");
}

const rows = async () =>
  within(await screen.findByRole("region", { name: /Compare/ })).getAllByRole("listitem");

describe("a shop's record beside its price", () => {
  it("stands with the best offer and in the list of sellers", async () => {
    openProduct(OFFER, OTHER);

    const [first, second] = await rows();
    expect(first).toHaveTextContent("93% of 48 orders went well");
    expect(second).toHaveTextContent("Too few orders to tell yet");
    const box = screen.getByText("Best offer from").closest("div")!;
    expect(box).toHaveTextContent("93% of 48 orders went well");
  });

  it("says so in words when many orders did not go well", async () => {
    openProduct({ ...OFFER, seller_record: { orders: 20, good: 12 } }, OTHER);

    expect((await rows())[0]).toHaveTextContent("Only 60% of 20 orders went well");
  });

  it("stays quiet while no seller has one", async () => {
    openProduct({ ...OFFER, seller_record: null }, OTHER);

    for (const row of await rows()) expect(row).not.toHaveTextContent(/orders/);
  });
});

const SELLER = {
  id: "s1",
  email: "sa@example.com",
  full_name: "Sita Seller",
  phone: null,
  role: "seller",
  is_guest: false,
  seller_profile: { business_name: "Patan Mart", verification_status: "verified" },
};

function openOverview(record: object) {
  document.cookie = "tcn_csrf=csrf-token-123; path=/";
  mockApi({
    "GET /api/v1/auth/me": () => json(SELLER),
    "GET /api/v1/seller/payouts": () => json({ items: [] }),
    "GET /api/v1/seller/dashboard": () =>
      json({
        orders: {
          to_ship: 0,
          last_day: 0,
          failed_delivery: 0,
          on_the_way: 0,
          awaiting_payment: 0,
          returns_and_disputes: 0,
          completed: 0,
          cancelled_or_refunded: 0,
        },
        sales_days: 30,
        sales: [],
        sales_orders: 0,
        sales_gross_paisa: 0,
        top_products: [],
        listings: { all: 1, low_stock: 0, hidden: 0 },
        low_stock: [],
        restock_alerts: 0,
        record,
        record_from: 10,
      }),
  });
  renderApp("/seller");
  return screen.findByRole("region", { name: "How your orders went" });
}

describe("a shop's record for its seller", () => {
  it("shows what buyers see, and what pulls it down", async () => {
    const card = await openOverview(RECORD);

    expect(card).toHaveTextContent("93% of 48 orders went well");
    expect(card).toHaveTextContent("2 came late");
    expect(card).toHaveTextContent("Buyers see this beside your prices and on your shop page.");
  });

  it("says how far it is until buyers see it", async () => {
    const card = await openOverview({ ...NO_ORDERS, orders: 3, good: 2, late: 1 });

    expect(card).toHaveTextContent("Buyers see this once 10 orders have ended. So far: 3.");
    expect(card).toHaveTextContent("1 came late");
  });

  it("does not speak of percentages before the first order", async () => {
    const card = await openOverview(NO_ORDERS);

    expect(card).toHaveTextContent("Buyers see this once 10 orders have ended. So far: 0.");
    expect(card).not.toHaveTextContent("%");
  });
});
