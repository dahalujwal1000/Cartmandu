import { screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { json, mockApi, NO_ADS } from "./mockApi";
import { renderApp } from "./renderApp";
import { windowOf } from "./windowOf";

/** Wide screens have five or six products in a row. Every page asks for as many as fill its rows
 * (DESIGN.md, Layout), and the home page still shows nothing twice. */

const LAPTOP = 1366;
const BIG = 1920;

function product(id: string) {
  return {
    id,
    slug: id,
    name_en: id,
    name_ne: null,
    brand: null,
    category: { slug: "home-lifestyle", name_en: "Home & Lifestyle", name_ne: null },
    best_price_paisa: 120_000,
    mrp_paisa: null,
    offer_count: 1,
    in_stock: true,
    cod_available: true,
    image: null,
    rating_average: null,
    rating_count: 0,
  };
}
const deal = (id: string) => ({
  product: product(id),
  offer_id: "offer-" + id,
  seller_name: "Patan Mart",
  price_paisa: 80_000,
  delivery_fee_paisa: 0,
  usual_price_paisa: 100_000,
  drop_percent: 20,
});
const ad = (id: string) => ({
  product: product(id),
  brand: "Patan Mart",
  audience: "",
  token: "t-" + id,
});

const query = (request: Request) => new URL(request.url).searchParams;
/** As many as were asked for: `lamp 1`, `lamp 2` and so on. */
const asMany = <T,>(request: Request, name: string, make: (id: string) => T) =>
  Array.from({ length: Number(query(request).get("limit")) }, (_, i) => make(`${name}-${i + 1}`));

/** A shop at Christmas with more products than any page shows. The shelf, the popular row and the
 * new arrivals all start with the same ones. */
function shop(routes = {}) {
  const api = mockApi({
    "GET /api/v1/festival/look": () => json({ look: "calendar" }),
    "GET /api/v1/festival/picks": (request) =>
      json({
        district: "Kathmandu",
        items: asMany(request, "lamp", (id) => ({
          product: product(id),
          offer_id: "offer-" + id,
          order_by: "2026-12-22",
        })),
      }),
    "GET /api/v1/festival/gifts": (request) =>
      json({
        district: "Kathmandu",
        items: asMany(request, "gift", (id) => ({
          product: product(id),
          offer_id: "offer-" + id,
          order_by: "2026-12-22",
          arrives: "2026-12-22",
        })),
        total: 60,
        people: ["her"],
        budgets: [],
      }),
    "GET /api/v1/ads/home": () => json({ ...NO_ADS, sponsored: [ad("paid-1"), ad("paid-2")] }),
    "GET /api/v1/recommendations": (request) =>
      json({
        items: asMany(request, "lamp", (id) => ({ product: product(id), reason: "popular" })),
        fallback: false,
        model_version: null,
      }),
    "GET /api/v1/deals": (request) =>
      json({ items: asMany(request, "deal", deal), next_cursor: null }),
    "GET /api/v1/products": (request) =>
      json({ items: asMany(request, "lamp", product), next_cursor: null }),
    ...routes,
  });
  const limits = (path: string) =>
    api.requests
      .filter((request) => new URL(request.url).pathname === path)
      .map((request) => query(request).get("limit"));
  return { ...api, limits };
}

const names = (region: HTMLElement) =>
  within(region)
    .queryAllByRole("heading", { level: 3 })
    .map((heading) => heading.textContent);
const section = async (name: string) => names(await screen.findByRole("region", { name }));

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"], now: new Date("2026-12-20T14:00:00Z") });
  localStorage.clear();
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("full rows on wide screens", () => {
  it.each([
    [LAPTOP, 5],
    [BIG, 6],
  ])("home at %i pixels fills rows of %i, and shows nothing twice", async (width, columns) => {
    windowOf(width);
    shop();
    renderApp("/");

    await waitFor(async () => expect(await section("New arrivals")).toHaveLength(2 * columns));
    const shelf = await section("For Christmas");
    const popular = await section("Popular right now");
    const deals = await section("Real deals");
    expect([shelf.length, popular.length, deals.length]).toEqual([
      2 * columns,
      2 * columns,
      columns,
    ]);
    // Paid places stay the first and the sixth.
    expect([popular[0], popular[5]]).toEqual(["paid-1", "paid-2"]);
    const all = [...shelf, ...popular, ...deals, ...(await section("New arrivals"))];
    expect(new Set(all).size).toBe(all.length);
  });

  it.each([
    [LAPTOP, 4],
    [BIG, 5],
  ])("a category at %i pixels fills rows of %i", async (width, columns) => {
    windowOf(width);
    shop({
      "GET /api/v1/categories/home-lifestyle": () =>
        json({
          category: {
            id: "c1",
            slug: "home-lifestyle",
            name_en: "Home & Lifestyle",
            name_ne: null,
            children: [],
          },
          parent: null,
        }),
    });
    renderApp("/c/home-lifestyle");

    await waitFor(async () => expect(await section("New arrivals")).toHaveLength(2 * columns));
    expect(await section("Real deals")).toHaveLength(columns);
  });

  it.each([
    [LAPTOP, "24"],
    [BIG, "25"],
  ])("the full list at %i pixels asks once, for %s", async (width, limit) => {
    windowOf(width);
    const { limits } = shop();
    renderApp("/products");
    await screen.findByRole("heading", { name: "lamp-1" });
    // The filters beside the list read the same answer.
    expect(limits("/api/v1/products")).toEqual([limit]);
  });

  it.each([
    [LAPTOP, "25", "15"],
    [BIG, "24", "12"],
  ])("deals and gifts at %i pixels ask for %s and %s", async (width, deals, gifts) => {
    windowOf(width);
    const { limits } = shop();
    const page = renderApp("/deals");
    await screen.findAllByRole("heading", { name: "deal-1" });
    expect(new Set(limits("/api/v1/deals"))).toEqual(new Set([deals]));
    page.unmount();

    renderApp("/gifts/christmas");
    await screen.findByRole("heading", { name: "gift-1" });
    expect(limits("/api/v1/festival/gifts")).toEqual([gifts]);
  });
});
