import { screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";

import { json, mockApi } from "./mockApi";
import { renderApp } from "./renderApp";

/** Gift orders (Nepal roadmap N4): the slips that go in the parcel never show a price. */

afterEach(() => {
  document.cookie = "tcn_csrf=; expires=Thu, 01 Jan 1970 00:00:00 GMT; path=/";
});

const MESSAGE = "<b>Happy Tihar</b>, Aama!\nWith love, Sita";
const ITEM = {
  id: "i1",
  product_slug: "kettle",
  name_en: "Electric Kettle",
  name_ne: null,
  image: null,
  variant_attributes: {},
  unit_price_paisa: 200000,
  quantity: 2,
  line_total_paisa: 400000,
};

describe("gift slip", () => {
  it("shows the message as plain text and the items without any price", async () => {
    document.cookie = "tcn_csrf=csrf-token-123; path=/";
    mockApi({
      "GET /api/v1/auth/me": () =>
        json({
          id: "u1",
          email: "sita@example.com",
          full_name: "Sita Buyer",
          role: "buyer",
          is_guest: false,
          seller_profile: null,
        }),
      "GET /api/v1/orders/o1/gift-slip": () =>
        json({
          number: "CM-001234",
          placed_at: "2026-12-05T08:00:00Z",
          seller_name: "Patan Mart",
          recipient_name: "Maya Gurung",
          gift_message: MESSAGE,
          items: [
            {
              name_en: "Electric Kettle",
              name_ne: null,
              variant_attributes: { size: "2 L" },
              quantity: 2,
            },
          ],
        }),
    });
    renderApp("/orders/o1/gift-slip");

    expect(await screen.findByRole("heading", { level: 1, name: "A gift for you" })).toBeVisible();
    const sheet = screen.getByRole("article");
    expect(screen.getByText(/<b>Happy Tihar<\/b>, Aama!/)).toBeVisible();
    expect(sheet.querySelector("b")).toBeNull();
    expect(sheet).toHaveTextContent("For Maya Gurung");
    expect(sheet).toHaveTextContent("Electric KettleSize: 2 L");
    expect(sheet.textContent).not.toMatch(/Rs\.|रु/);
  });
});

describe("packing slip of a gift", () => {
  it("shows the message and no amount when prepaid", async () => {
    document.cookie = "tcn_csrf=csrf-token-123; path=/";
    mockApi({
      "GET /api/v1/auth/me": () =>
        json({
          id: "s1",
          email: "s001.seller@example.com",
          full_name: "Sana Seller",
          role: "seller",
          is_guest: false,
          seller_profile: { business_name: "Patan Mart", verification_status: "verified" },
        }),
      "GET /api/v1/seller/dashboard": () => json({ restock_alerts: 0 }),
      "GET /api/v1/seller/orders/o1/slip": () =>
        json({
          number: "CM-001234",
          placed_at: "2026-12-05T08:00:00Z",
          status: "PAID_HELD",
          payment_method: "esewa",
          shop_name: "Patan Mart",
          ships_from_district: "Lalitpur",
          items: [ITEM],
          address: {
            recipient_name: "Maya Gurung",
            phone: "9800000011",
            province: "Bagmati",
            district: "Lalitpur",
            municipality: "Lalitpur Metropolitan City",
            ward: 5,
            tole: "Pulchowk",
            landmark: null,
            lat: null,
            lng: null,
            quality_flags: [],
          },
          cod_to_collect_paisa: 0,
          is_gift: true,
          gift_message: MESSAGE,
        }),
    });
    renderApp("/seller/orders/o1/slip");

    expect(await screen.findByRole("heading", { level: 1, name: "CM-001234" })).toBeVisible();
    const gift = screen.getByRole("region", { name: "Gift: put no bill or price in the parcel" });
    expect(gift).toHaveTextContent("With love, Sita");
    expect(screen.getByRole("article").textContent).not.toMatch(/Rs\.|रु/);
  });
});
