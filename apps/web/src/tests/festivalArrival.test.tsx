import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import i18n from "../i18n";
import { json, mockApi } from "./mockApi";
import { renderApp } from "./renderApp";

/** The product page says whether the product should arrive before the festival (ADR 0048). */

const PRODUCT = {
  id: "p1",
  slug: "star-lamp",
  name_en: "Star Lamp",
  name_ne: null,
  brand: null,
  description: null,
  category: { slug: "home-lifestyle", name_en: "Home & Lifestyle", name_ne: null },
  parent_category: null,
  mrp_paisa: null,
  best_price_paisa: 120_000,
  is_local_product: false,
  images: [],
  price_history: [],
  lowest_in_30_days: false,
};
const OFFER = {
  id: "o1",
  seller_id: "s1",
  seller_name: "Patan Mart",
  seller_verified: true,
  price_paisa: 120_000,
  delivery_fee_paisa: 0,
  landed_price_paisa: 120_000,
  stock: 4,
  cod_available: true,
  delivery_days_min: 2,
  delivery_days_max: 3,
};
const DISTRICT = "cartmandu.deliveryDistrict";

/** The product page on this day, with this delivery estimate for Kaski. */
async function open(
  day: string,
  [days_min, days_max]: [number, number],
  { stock = 4, look = "calendar" } = {},
) {
  vi.setSystemTime(new Date(`${day}T06:00:00Z`));
  mockApi({
    "GET /api/v1/festival/look": () => json({ look }),
    "GET /api/v1/products/star-lamp": () =>
      json({
        ...PRODUCT,
        variants: [{ id: "v1", sku: "S1", attributes: {}, offers: [{ ...OFFER, stock }] }],
      }),
    "GET /api/v1/delivery/estimate": () =>
      json({
        district: "Kaski",
        estimates: [
          { offer_id: "o1", zone: "far", fee_paisa: 0, days_min, days_max, cod_available: true },
        ],
      }),
  });
  renderApp("/products/star-lamp");
  await screen.findByRole("heading", { level: 1 });
}
const estimated = (days: string) => screen.findAllByText(new RegExp(days));

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  localStorage.setItem(DISTRICT, "Kaski");
});
afterEach(() => {
  vi.useRealTimers();
  localStorage.clear();
});

describe("a product page near a festival", () => {
  it("says until when to order for it to arrive before the festival", async () => {
    await open("2026-12-18", [2, 4]);
    // It should be there on the 24th at the latest, four days after the order.
    expect(
      await screen.findByText("Should arrive before Christmas. Order by Sun 20 Dec."),
    ).toBeVisible();
  });

  it("counts Dashain to its Tika", async () => {
    await open("2027-10-01", [2, 4]);
    expect(
      await screen.findByText("Should arrive before Dashain Tika. Order by Tue 5 Oct."),
    ).toBeVisible();
  });

  it("says today when today is the last day", async () => {
    await open("2026-12-20", [2, 4]);
    expect(
      await screen.findByText("Should arrive before Christmas if you order today."),
    ).toBeVisible();
  });

  it("does not promise what only the fastest delivery would reach", async () => {
    await open("2026-12-21", [2, 4]);
    expect(await screen.findByText("May arrive after Christmas.")).toBeVisible();
  });

  it("says plainly when it is too late", async () => {
    await open("2026-12-23", [2, 4]);
    expect(await screen.findByText("Should arrive after Christmas.")).toBeVisible();
  });

  it("goes on with New Year on the day after Christmas", async () => {
    await open("2026-12-26", [2, 4]);
    expect(await screen.findByText(/^Should arrive before New Year\./)).toBeVisible();
  });

  it("speaks Nepali", async () => {
    await i18n.changeLanguage("ne");
    try {
      await open("2026-12-18", [2, 4]);
      expect(await screen.findByText(/^क्रिसमसअघि पुग्ने अनुमान छ।/)).toBeVisible();
    } finally {
      await i18n.changeLanguage("en");
    }
  });

  it("asks for a district first", async () => {
    localStorage.clear();
    await open("2026-12-18", [2, 4]);
    expect(screen.queryByText(/Christmas\b.*Order|arrive (before|after)/)).toBeNull();
    const select = await screen.findByRole("combobox", { name: "Deliver to" });
    await within(select).findByRole("option", { name: "Kaski" });
    await userEvent.setup().selectOptions(select, "Kaski");
    expect(await screen.findByText(/^Should arrive before Christmas/)).toBeVisible();
  });

  it.each([
    ["no festival is near", "2027-01-15", {}],
    ["it is the day itself", "2026-12-25", {}],
    ["the shop wears its own look", "2026-12-18", { look: "classic" }],
    ["the product is out of stock", "2026-12-18", { stock: 0 }],
  ])("says nothing when %s", async (_, day, options) => {
    await open(day, [2, 4], options);
    // Who has nothing left says nothing about delivery either.
    await estimated("stock" in options ? "Out of stock" : "Delivery in 2.4 days");
    await waitFor(() => expect(screen.queryByText(/arrive (before|after)/)).toBeNull());
  });
});
