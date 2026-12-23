import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";

import { json, mockApi, problem } from "./mockApi";
import { renderApp } from "./renderApp";

afterEach(() => {
  document.cookie = "tcn_csrf=; expires=Thu, 01 Jan 1970 00:00:00 GMT; path=/";
  vi.restoreAllMocks();
});

const SELLER = {
  id: "s1",
  email: "sa@example.com",
  full_name: "Sita Seller",
  role: "seller",
  is_guest: false,
  seller_profile: { business_name: "Patan Mart", verification_status: "verified" },
};
const KETTLE = {
  offer_id: "of1",
  product_slug: "kettle",
  name_en: "Electric Kettle",
  name_ne: null,
  brand: "Himali",
  sku: "K-1",
  variant_attributes: {},
  category_slug: "home-kitchen",
  image: null,
  mrp_paisa: null,
  price_paisa: 200000,
  delivery_fee_paisa: 0,
  stock: 8,
  cod_available: true,
  delivery_days_min: 2,
  delivery_days_max: 4,
  is_active: true,
  low_stock: false,
  updated_at: "2026-12-08T06:00:00Z",
};
const SHOE_41 = {
  ...KETTLE,
  offer_id: "s41",
  product_slug: "walking-shoe",
  name_en: "Walking shoe",
  sku: "W-EU41",
  variant_attributes: { size: "EU 41" },
  mrp_paisa: 180000,
  price_paisa: 150000,
  stock: 4,
  low_stock: true,
};
const SHOE_42 = {
  ...SHOE_41,
  offer_id: "s42",
  sku: "W-EU42",
  variant_attributes: { size: "EU 42" },
  stock: 9,
  low_stock: false,
};
const COUNTS = { all: 3, low_stock: 1, hidden: 0 };

const page = (...items: object[]) => ({
  items,
  total: items.length,
  counts: COUNTS,
  next_offset: null,
});

function shopWith(...items: object[]) {
  document.cookie = "tcn_csrf=csrf-token-123; path=/";
  return {
    "GET /api/v1/auth/me": () => json(SELLER),
    "GET /api/v1/seller/dashboard": () => json({ orders: {}, listings: COUNTS, low_stock: [] }),
    "GET /api/v1/seller/products": () => json(page(...items)),
  };
}

const sizes = () => screen.findByRole("list", { name: "Sizes of Walking shoe" });

describe("sizes in the seller's product list", () => {
  it("shows a product once, with a line for each size", async () => {
    mockApi(shopWith(KETTLE, SHOE_41, SHOE_42));
    renderApp("/seller/products");

    const lines = within(await sizes()).getAllByRole("listitem");
    expect(lines).toHaveLength(2);
    expect(lines[0]).toHaveTextContent("Size: EU 41");
    expect(lines[0]).toHaveTextContent("SKU W-EU41");
    expect(lines[0]).toHaveTextContent("Only 4 left");
    expect(lines[1]).toHaveTextContent("Size: EU 42");
    expect(lines[1]).toHaveTextContent("9 in stock");
    expect(screen.getAllByRole("heading", { name: "Walking shoe" })).toHaveLength(1);
    expect(screen.getByRole("heading", { name: "Electric Kettle" })).toBeVisible();
  });

  it("names the size of a listing that stands on its own", async () => {
    mockApi(shopWith(SHOE_41, KETTLE));
    renderApp("/seller/products?view=low_stock");

    const row = (await screen.findByRole("heading", { name: "Walking shoe" })).closest("li")!;
    expect(row).toHaveTextContent("Size: EU 41");
    expect(
      within(row).getByRole("button", { name: "Edit Walking shoe Size: EU 41" }),
    ).toBeVisible();
  });

  it("offers to edit only the sizes shown when the list is filtered", async () => {
    mockApi(shopWith(SHOE_41, SHOE_42));
    renderApp("/seller/products?view=low_stock");

    expect(
      await screen.findByRole("button", { name: "Edit these 2 sizes of Walking shoe" }),
    ).toBeVisible();
    expect(screen.queryByRole("button", { name: /^Edit all sizes/ })).toBeNull();
  });

  it("changes one size", async () => {
    const { requests } = mockApi({
      ...shopWith(SHOE_41, SHOE_42),
      "PATCH /api/v1/seller/offers/s42": () => json({ ...SHOE_42, price_paisa: 145000 }),
    });
    const user = userEvent.setup();
    renderApp("/seller/products");

    await user.click(await screen.findByRole("button", { name: "Edit Walking shoe Size: EU 42" }));
    const price = screen.getByLabelText("Price (Rs)");
    await user.clear(price);
    await user.type(price, "1450");
    await user.click(screen.getByRole("button", { name: "Save" }));

    const line = within(await sizes()).getAllByRole("listitem")[1]!;
    expect(await within(line).findByText("Saved.")).toBeVisible();
    const patch = requests.find((r) => r.method === "PATCH")!;
    expect(await patch.json()).toEqual({ price_paisa: 145000 });
  });
});

describe("editing all sizes together", () => {
  const open = async (user: ReturnType<typeof userEvent.setup>) =>
    user.click(await screen.findByRole("button", { name: "Edit all sizes of Walking shoe" }));

  it("changes the price of every size and the stock of one, in one go", async () => {
    const { requests } = mockApi({
      ...shopWith(SHOE_41, SHOE_42),
      "PATCH /api/v1/seller/offers": () => json([SHOE_41, SHOE_42]),
    });
    const user = userEvent.setup();
    renderApp("/seller/products");
    await open(user);

    const price = screen.getByLabelText("Price (Rs)");
    expect(price).toHaveValue("1500");
    await user.clear(price);
    await user.type(price, "1900");
    await user.click(screen.getByRole("button", { name: "Save" }));
    expect(screen.getByText("The price cannot be higher than the MRP.")).toBeVisible();
    await user.clear(price);
    await user.type(price, "1400");
    const stock = screen.getByRole("group", { name: "Stock per size" });
    const eu42 = within(stock).getByLabelText("EU 42");
    expect(eu42).toHaveValue("9");
    await user.clear(eu42);
    await user.type(eu42, "20");
    await user.click(screen.getByRole("button", { name: "Save" }));

    expect(await screen.findByText("Saved.")).toBeVisible();
    const patches = requests.filter((r) => r.method === "PATCH");
    expect(patches).toHaveLength(1);
    expect(await patches[0]!.json()).toEqual({
      offers: [
        { offer_id: "s41", price_paisa: 140000 },
        { offer_id: "s42", price_paisa: 140000, stock: 20 },
      ],
    });
  });

  it("keeps prices that differ when their field stays empty", async () => {
    const { requests } = mockApi({
      ...shopWith(SHOE_41, { ...SHOE_42, price_paisa: 160000, is_active: false }),
      "PATCH /api/v1/seller/offers": () => json([]),
    });
    const user = userEvent.setup();
    renderApp("/seller/products");
    await open(user);

    const price = screen.getByLabelText("Price (Rs)");
    expect(price).toHaveValue("");
    expect(price).toHaveAccessibleDescription("Differs per size. Leave empty to keep it.");
    expect(screen.getByLabelText<HTMLInputElement>("Show to buyers").indeterminate).toBe(true);
    const eu41 = screen.getByLabelText("EU 41");
    await user.clear(eu41);
    await user.type(eu41, "6");
    await user.click(screen.getByRole("button", { name: "Save" }));

    await waitFor(() => expect(requests.some((r) => r.method === "PATCH")).toBe(true));
    const patch = requests.find((r) => r.method === "PATCH")!;
    expect(await patch.json()).toEqual({ offers: [{ offer_id: "s41", stock: 6 }] });
  });

  it("asks for a price that was the same everywhere and is now empty", async () => {
    const { requests } = mockApi(shopWith(SHOE_41, SHOE_42));
    const user = userEvent.setup();
    renderApp("/seller/products");
    await open(user);

    await user.clear(screen.getByLabelText("Price (Rs)"));
    const eu41 = screen.getByLabelText("EU 41");
    await user.clear(eu41);
    await user.click(screen.getByRole("button", { name: "Save" }));

    expect(screen.getByText(/^Enter a price from Rs 0.01/)).toBeVisible();
    expect(eu41).toHaveAccessibleDescription(/^Enter a whole number from 0/);
    expect(requests.some((r) => r.method === "PATCH")).toBe(false);
  });

  it("says so when the shop refuses, and keeps what was typed", async () => {
    mockApi({
      ...shopWith(SHOE_41, SHOE_42),
      "PATCH /api/v1/seller/offers": () => problem(403, "seller_not_verified"),
    });
    const user = userEvent.setup();
    renderApp("/seller/products");
    await open(user);

    const eu41 = screen.getByLabelText("EU 41");
    await user.clear(eu41);
    await user.type(eu41, "6");
    await user.click(screen.getByRole("button", { name: "Save" }));

    expect(await screen.findByRole("alert")).toHaveTextContent(/verif/i);
    expect(eu41).toHaveValue("6");
  });
});

describe("the size elsewhere in the seller panel", () => {
  it("shows which size is nearly sold out, also under a long name", async () => {
    mockApi({
      ...shopWith(),
      "GET /api/v1/seller/dashboard": () =>
        json({
          orders: {
            to_ship: 0,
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
          listings: COUNTS,
          low_stock: [SHOE_41],
          restock_alerts: 0,
          record: { orders: 0, good: 0, late: 0, cancelled: 0, returned: 0, poorly_rated: 0 },
          record_from: 10,
        }),
    });
    renderApp("/seller");

    const row = await screen.findByRole("button", { name: /^Walking shoe Size: EU 41/ });
    const size = within(row).getByText("Size: EU 41");
    expect(size.closest(".line-clamp-2")).toBeNull();
  });

  it("says which size to restock", async () => {
    mockApi({
      ...shopWith(),
      "GET /api/v1/seller/restock": () =>
        json({
          items: [
            {
              offer_id: "s41",
              product_slug: "walking-shoe",
              name_en: "Walking shoe",
              name_ne: null,
              variant_attributes: { size: "EU 41" },
              image: null,
              stock: 0,
              sold_last_7_days: 3,
              forecast_units: null,
              days_of_cover: null,
              restock_needed: false,
              suggested_quantity: 0,
              computed_at: null,
              stale: false,
            },
          ],
          alerts: 0,
          horizon_days: 7,
          lead_time_days: 3,
          last_run: null,
          model_version: null,
        }),
    });
    renderApp("/seller/restock");

    const row = (await screen.findByRole("link", { name: "Walking shoe" })).closest("li")!;
    expect(row).toHaveTextContent("Size: EU 41");
  });

  it("says which size of a product is in a sale", async () => {
    mockApi({
      ...shopWith(SHOE_41, SHOE_42),
      "GET /api/v1/seller/sales": () =>
        json([
          {
            event: {
              id: "e1",
              slug: "dashain-sale",
              name_en: "Dashain Sale",
              name_ne: "दशैं सेल",
              starts_at: "2026-12-01T00:00:00Z",
              ends_at: "2099-12-30T00:00:00Z",
              status: "running",
              theme: "classic",
            },
            offers: [
              {
                offer_id: "s41",
                product_slug: "walking-shoe",
                product_name: "Walking shoe",
                variant_attributes: { size: "EU 41" },
                sale_price_paisa: 120000,
                regular_price_paisa: 150000,
                unit_cap: 5,
                units_sold: 1,
              },
            ],
          },
        ]),
    });
    renderApp("/seller/sales");

    const name = await screen.findByRole("link", { name: "Walking shoe, Size: EU 41" });
    expect(name.closest("li")).toHaveTextContent("at Rs. 1,200 (1 of 5 sold)");
  });
});
