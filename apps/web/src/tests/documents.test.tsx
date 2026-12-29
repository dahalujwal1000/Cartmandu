import { screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";

import { json, mockApi, problem } from "./mockApi";
import { renderApp } from "./renderApp";

const ITEM = {
  id: "i1",
  product_slug: "kettle",
  name_en: "Electric Kettle",
  name_ne: null,
  image: null,
  variant_attributes: {},
  unit_price_paisa: 200000,
  quantity: 1,
  line_total_paisa: 200000,
};
const RECEIPT = {
  number: "CM-001234",
  placed_at: "2026-12-05T08:00:00Z",
  status: "COMPLETED",
  payment_method: "cod",
  seller_name: "Patan Mart",
  seller_pan: "600000003",
  seller_vat_registered: true,
  ships_from_district: "Lalitpur",
  buyer_name: "Maya Gurung",
  deliver_to: "Lalitpur Metropolitan City, Lalitpur",
  items: [ITEM],
  subtotal_paisa: 200000,
  delivery_fee_paisa: 0,
  discount_paisa: 0,
  total_paisa: 200000,
  vat_included_paisa: 23009,
};
const SELLER = {
  id: "s1",
  email: "sa@example.com",
  full_name: "Sita Seller",
  phone: null,
  role: "seller",
  is_guest: false,
  seller_profile: { business_name: "Patan Mart", verification_status: "verified" },
};

afterEach(() => {
  document.cookie = "tcn_csrf=; expires=Thu, 01 Jan 1970 00:00:00 GMT; path=/";
});

const COUNTER = {
  id: "p1",
  name: "New Road counter",
  district: "Kathmandu",
  address: "New Road 5",
  opening_hours: "10-18",
  phone: "9800000101",
};
const SLIP = {
  number: "CM-001234",
  placed_at: "2026-12-05T08:00:00Z",
  status: "COD_PENDING",
  payment_method: "cod",
  shop_name: "Patan Mart",
  ships_from_district: "Lalitpur",
  items: [{ ...ITEM, variant_attributes: { size: "42", colour: "Black" } }],
  address: {
    recipient_name: "Maya Gurung",
    phone: "9800000011",
    province: "Bagmati",
    district: "Lalitpur",
    municipality: "Lalitpur Metropolitan City",
    ward: 5,
    tole: "Pulchowk",
    landmark: "Opposite the campus gate",
    lat: null,
    lng: null,
    quality_flags: [],
  },
  cod_to_collect_paisa: 200000,
};

function openSlip(slip: object) {
  document.cookie = "tcn_csrf=csrf-token-123; path=/";
  mockApi({
    "GET /api/v1/auth/me": () => json(SELLER),
    "GET /api/v1/seller/dashboard": () => json({ restock_alerts: 0 }),
    "GET /api/v1/seller/orders/o1/slip": () => json(slip),
  });
  renderApp("/seller/orders/o1/slip");
}

describe("receipt", () => {
  it("says at which counter it is collected", async () => {
    mockApi({
      "GET /api/v1/orders/o1/receipt": () => json({ ...RECEIPT, pickup_point: COUNTER.name }),
    });
    renderApp("/orders/o1/receipt");
    expect(await screen.findByText("Collect from: New Road counter")).toBeVisible();
  });

  it("shows the seller, lines, total and VAT included, never 'tax invoice' as a claim", async () => {
    mockApi({ "GET /api/v1/orders/o1/receipt": () => json(RECEIPT) });
    renderApp("/orders/o1/receipt");
    expect(await screen.findByRole("heading", { name: "Receipt for a demo order" })).toBeVisible();
    expect(screen.getByText(/Not a tax invoice/)).toBeVisible();
    expect(screen.getByText("PAN/VAT no. 600000003 (sample)")).toBeVisible();
    expect(screen.getByText("Includes VAT 13%")).toBeVisible();
    expect(screen.getByText("Rs. 230.09")).toBeVisible();
    expect(screen.getByRole("button", { name: "Print or save as PDF" })).toBeVisible();
  });

  it("has no VAT line for sellers not registered for VAT", async () => {
    mockApi({
      "GET /api/v1/orders/o1/receipt": () =>
        json({ ...RECEIPT, seller_vat_registered: false, vat_included_paisa: null }),
    });
    renderApp("/orders/o1/receipt");
    await screen.findByRole("heading", { name: "Receipt for a demo order" });
    expect(screen.queryByText("Includes VAT 13%")).toBeNull();
  });

  it("says so when the order is not the shopper's", async () => {
    mockApi({ "GET /api/v1/orders/o1/receipt": () => problem(404, "order_not_found") });
    renderApp("/orders/o1/receipt");
    expect(await screen.findByText("We could not find that order.")).toBeVisible();
  });
});

describe("packing slip", () => {
  it("shows the address with landmark and ward, and the cash to collect", async () => {
    openSlip(SLIP);
    expect(await screen.findByRole("heading", { level: 1, name: "CM-001234" })).toBeVisible();
    expect(screen.getByText("Pulchowk, Ward 5, Lalitpur Metropolitan City")).toBeVisible();
    expect(screen.getByText("Landmark: Opposite the campus gate")).toBeVisible();
    expect(screen.getByText("Collect Rs. 2,000 in cash")).toBeVisible();
    expect(screen.getByText("Size: 42 · Colour: Black")).toBeVisible();
  });

  it("sends a parcel that is collected to the counter, not to the buyer's home", async () => {
    openSlip({ ...SLIP, address: { ...SLIP.address, pickup_point: COUNTER } });
    const to = (await screen.findByRole("heading", { name: "Deliver to" })).parentElement!;
    expect(to).toHaveTextContent(
      /New Road counter.*New Road 5, Kathmandu.*Maya Gurung.*9800000011/,
    );
    expect(to).not.toHaveTextContent(/Pulchowk|Opposite the campus gate/);
  });
});
