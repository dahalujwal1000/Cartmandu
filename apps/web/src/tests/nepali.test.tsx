import { screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import i18n from "../i18n";
import { json, mockApi } from "./mockApi";
import { renderApp } from "./renderApp";

const KETTLE = {
  id: "i1",
  offer_id: "o1",
  product_slug: "kettle",
  name_en: "Philips Kettle",
  name_ne: "केतली",
  image: null,
  variant_attributes: {},
  unit_price_paisa: 200000,
  quantity: 3,
  line_total_paisa: 600000,
  max_quantity: 5,
  cod_available: true,
  delivery_days_min: 1,
  delivery_days_max: 2,
  issue: null,
};
const CART = {
  groups: [
    {
      seller_id: "s1",
      seller_name: "Patan Mart",
      seller_verified: true,
      ships_from_district: "Kathmandu",
      items: [KETTLE],
      subtotal_paisa: 600000,
      delivery_fee_paisa: 10000,
    },
  ],
  item_count: 3,
  subtotal_paisa: 600000,
  delivery_fee_paisa: 10000,
  total_paisa: 610000,
  can_checkout: true,
};
const NAME = "केतली · Philips Kettle";

describe("shopping in Nepali", () => {
  beforeEach(async () => void (await i18n.changeLanguage("ne")));
  afterEach(async () => void (await i18n.changeLanguage("en")));

  it("writes every number in a text with Nepali digits", () => {
    expect(i18n.t("cart.itemCount", { count: 13 })).toBe("(१३ सामान)");
    expect(i18n.t("catalog.deliveryDays", { min: 2, max: 13 })).toMatch(/^[^0-9]*२–१३[^0-9]*$/);
    expect(i18n.t("catalog.deliveryDays", { min: 2, max: 13, lng: "en" })).toContain("2–13");
    // What is already text (an order number, a name) stays as it is.
    expect(i18n.t("cart.removeItem", { name: "Galaxy A15" })).toContain("Galaxy A15");
  });

  it("names the product in Nepali in the cart", async () => {
    mockApi({ "GET /api/v1/cart": () => json(CART) });
    renderApp("/cart");
    expect(await screen.findByRole("link", { name: NAME })).toBeInTheDocument();
    expect(document.querySelector("main")?.textContent).not.toMatch(/\d/);
  });

  it("names the product in Nepali at checkout", async () => {
    mockApi({ "GET /api/v1/cart": () => json(CART) });
    renderApp("/checkout");
    expect((await screen.findAllByText(NAME)).length).toBeGreaterThan(0);
  });
});
