import { screen, within } from "@testing-library/react";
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
  afterEach(async () => {
    window.localStorage.clear();
    await i18n.changeLanguage("en");
  });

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

  it("names districts in Nepali, and asks the shop with the names it knows", async () => {
    window.localStorage.setItem("cartmandu.deliveryDistrict", "Kaski");
    const asked: string[] = [];
    mockApi({
      "GET /api/v1/cart": () => json(CART),
      "GET /api/v1/delivery/estimate": (request) => {
        asked.push(new URL(request.url).searchParams.get("district")!);
        const terms = { zone: "city", days_min: 2, days_max: 3, fee_paisa: 15000 };
        return json({
          district: "Kaski",
          estimates: [{ offer_id: "o1", ...terms, cod_available: true }],
        });
      },
    });
    renderApp("/cart");
    const kaski = await screen.findByRole("option", { name: "कास्की" });
    expect(kaski).toHaveValue("Kaski");
    expect(kaski.closest("select")).toHaveValue("Kaski");
    expect(within(kaski.closest("select")!).queryByText(/[a-z]/i)).not.toBeInTheDocument();
    expect(asked).toEqual(["Kaski"]);
    // Where it ships from, and what the fee is for.
    expect(screen.getByText(/काठमाडौं/, { selector: "p" })).toBeInTheDocument();
    expect(await screen.findByText(/कास्की/, { selector: "dt" })).toBeInTheDocument();
    expect(document.querySelector("main")?.textContent).not.toMatch(/Kaski|Kathmandu/);
  });

  it("names the product in Nepali at checkout", async () => {
    mockApi({ "GET /api/v1/cart": () => json(CART) });
    renderApp("/checkout");
    expect((await screen.findAllByText(NAME)).length).toBeGreaterThan(0);
  });
});
