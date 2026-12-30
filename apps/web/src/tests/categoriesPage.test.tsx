import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { json, mockApi, problem } from "./mockApi";
import { renderApp } from "./renderApp";
import { windowOf } from "./windowOf";

/** All categories on one page (DESIGN.md, Phones): a rail of icons on the left, what is in the
 * chosen one on the right. */
const entry = (
  slug: string,
  name_en: string,
  product_count?: number,
  children: unknown[] = [],
) => ({
  id: slug,
  slug,
  name_en,
  name_ne: null,
  product_count,
  children,
});
const CATEGORIES = [
  entry("electronic-devices", "Electronic Devices", 16, [entry("mobiles", "Mobiles", 16)]),
  entry("health-beauty", "Health & Beauty", 33, [
    entry("hair-bath", "Hair & Bath", 11),
    entry("skin-care", "Skin Care", 21),
    entry("oral-care", "Oral Care", 1),
  ]),
  entry("nepali-handicrafts", "Nepali Handicrafts", 11),
  entry("books-stationery", "Books & Stationery", 0),
];
const product = (n: number) => ({
  id: `p${n}`,
  slug: `product-${n}`,
  name_en: `Product ${n}`,
  name_ne: null,
  brand: null,
  category: { slug: "skin-care", name_en: "Skin Care", name_ne: null },
  best_price_paisa: 90_000 + n * 100,
  mrp_paisa: null,
  offer_count: 1,
  in_stock: true,
  cod_available: true,
  image: null,
  rating_average: null,
  rating_count: 0,
});
const some = (n: number) => ({ items: Array.from({ length: n }, (_, i) => product(i + 1)) });
const DEAL = {
  product: product(1),
  offer_id: "o1",
  seller_name: "Patan Mart",
  price_paisa: 80_000,
  delivery_fee_paisa: 5_000,
  usual_price_paisa: 100_000,
  drop_percent: 20,
};

const asked: string[] = [];
function shop(extra = {}) {
  asked.length = 0;
  mockApi({
    "GET /api/v1/categories": () => json(CATEGORIES),
    "GET /api/v1/products": (request: Request) => {
      const query = new URL(request.url).searchParams;
      asked.push(`${query.get("category")} ${query.get("sort")} ${query.get("limit")}`);
      return json({ ...some(Number(query.get("limit"))), next_cursor: null });
    },
    "GET /api/v1/deals": () => json({ items: [DEAL], next_cursor: null }),
    ...extra,
  });
}

const rail = async () => within(await screen.findByRole("navigation", { name: "All categories" }));
const chosen = (name: string) => screen.findByRole("region", { name });
const texts = (elements: HTMLElement[]) => elements.map((element) => element.textContent);

beforeEach(() => {
  localStorage.clear();
  windowOf(360);
  vi.useFakeTimers({ toFake: ["Date"], now: new Date("2027-01-12T06:00:00Z") });
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe("the page of all categories", () => {
  it("has deals and Nepali handicrafts first and everything last, and opens on handicrafts", async () => {
    shop();
    renderApp("/categories");

    expect(await screen.findByRole("heading", { level: 1, name: "Categories" })).toBeVisible();
    const entries = (await rail()).getAllByRole("link");
    expect(texts(entries)).toEqual([
      "Deals",
      "Nepali Handicrafts",
      "Devices",
      "Health & Beauty",
      "Books & Stationery",
      "All products",
    ]);
    const marked = entries.filter((link) => link.hasAttribute("aria-current"));
    expect(texts(marked)).toEqual(["Nepali Handicrafts"]);
    const inside = within(await chosen("Nepali Handicrafts"));
    expect(inside.getByRole("link", { name: "See all 11" })).toHaveAttribute(
      "href",
      "/c/nepali-handicrafts",
    );
    await waitFor(() => expect(document.title).toBe("All categories · Cartmandu"));
  });

  it("says how much is in each part of a category, the fullest first", async () => {
    shop();
    renderApp("/categories?in=health-beauty");
    const inside = within(await chosen("Health & Beauty"));
    const parts = within(inside.getByRole("list", { name: "In Health & Beauty" }));
    expect(texts(parts.getAllByRole("link"))).toEqual([
      "Skin Care21 items",
      "Hair & Bath11 items",
      "Oral Care1 item",
    ]);
    expect(parts.getByRole("link", { name: "Skin Care 21 items" })).toHaveAttribute(
      "href",
      "/c/skin-care",
    );
  });

  it("keeps the shop's order and shows no numbers while the server does not count", async () => {
    shop({
      "GET /api/v1/categories": () =>
        json([
          entry("health-beauty", "Health & Beauty", undefined, [
            entry("hair-bath", "Hair & Bath"),
            entry("skin-care", "Skin Care"),
          ]),
        ]),
    });
    renderApp("/categories");
    const inside = within(await chosen("Health & Beauty"));
    const parts = within(inside.getByRole("list", { name: "In Health & Beauty" }));
    expect(texts(parts.getAllByRole("link"))).toEqual(["Hair & Bath", "Skin Care"]);
    expect(inside.getByRole("link", { name: "See all" })).toHaveAttribute(
      "href",
      "/c/health-beauty",
    );
  });

  it("shows another category at once and from its top, and Back leaves the page", async () => {
    shop();
    const scrollTo = vi.fn();
    vi.stubGlobal("scrollTo", scrollTo);
    vi.stubGlobal("scrollY", 500);
    const user = userEvent.setup();
    const { router } = renderApp("/cart");
    await screen.findByRole("heading", { level: 1 });
    await router.navigate("/categories");
    await chosen("Nepali Handicrafts");
    scrollTo.mockClear();

    await user.click((await rail()).getByRole("link", { name: "Health & Beauty" }));

    expect(await chosen("Health & Beauty")).toBeVisible();
    expect(screen.queryByRole("region", { name: "Nepali Handicrafts" })).toBeNull();
    expect(scrollTo).toHaveBeenCalledWith(0, 0);
    expect(router.state.location.search).toBe("?in=health-beauty");
    await router.navigate(-1);
    expect(router.state.location.pathname).toBe("/cart");
  });

  it("shows the four newest products of the chosen category, and asks for no others", async () => {
    shop();
    renderApp("/categories?in=health-beauty");
    const newest = within(await screen.findByRole("list", { name: "New in Health & Beauty" }));
    expect(await newest.findAllByRole("listitem")).toHaveLength(4);
    const first = newest.getByRole("link", { name: /^Product 1/ });
    expect(first).toHaveAttribute("href", "/products/product-1");
    expect(first).toHaveTextContent("Rs. 901");
    expect(first).toHaveTextContent("with local delivery");
    expect(asked).toEqual(["health-beauty newest 4"]);
  });

  it("fills the row of a computer with them", async () => {
    windowOf(1366);
    shop();
    renderApp("/categories?in=health-beauty");
    const newest = within(await screen.findByRole("list", { name: "New in Health & Beauty" }));
    expect(await newest.findAllByRole("listitem")).toHaveLength(6);
  });

  it.each([
    ["do not load", () => problem(500, "server_error")],
    ["are not there", () => json({ items: [], next_cursor: null })],
  ])("shows the parts alone when new products %s", async (_, answer) => {
    shop({ "GET /api/v1/products": answer });
    renderApp("/categories?in=health-beauty");
    const inside = within(await chosen("Health & Beauty"));
    await waitFor(() =>
      expect(inside.queryByRole("heading", { name: "New in Health & Beauty" })).toBeNull(),
    );
    expect(inside.getByRole("link", { name: "Skin Care 21 items" })).toBeVisible();
    expect(inside.queryByRole("alert")).toBeNull();
  });

  it("falls back to the first category for an address that names none", async () => {
    shop();
    renderApp("/categories?in=no-such-thing");
    expect(await chosen("Nepali Handicrafts")).toBeVisible();
  });

  it("shows deals beside the rail, with the price and the offer of the deal", async () => {
    shop();
    const user = userEvent.setup();
    const { router } = renderApp("/categories");
    await user.click((await rail()).getByRole("link", { name: "Deals" }));
    const inside = within(await chosen("Deals"));
    const deal = await inside.findByRole("link", { name: /^Product 1/ });
    expect(deal).toHaveAttribute("href", "/products/product-1?offer=o1");
    expect(deal).toHaveTextContent("Rs. 850"); // with its delivery
    expect(deal).toHaveTextContent("Save Rs. 200");
    expect(inside.getByRole("link", { name: "See all" })).toHaveAttribute("href", "/deals");
    expect(router.state.location.search).toBe("?show=deals");
  });

  it("says so when there are no deals", async () => {
    shop({ "GET /api/v1/deals": () => json({ items: [], next_cursor: null }) });
    renderApp("/categories?show=deals");
    const inside = within(await chosen("Deals"));
    expect(await inside.findByText(/^No real deals right now/)).toBeVisible();
  });

  it("can ask for the deals again when they did not load", async () => {
    let fail = true;
    shop({
      "GET /api/v1/deals": () =>
        fail ? problem(500, "server_error") : json({ items: [DEAL], next_cursor: null }),
    });
    const user = userEvent.setup();
    renderApp("/categories?show=deals");
    const inside = within(await chosen("Deals"));
    const again = await inside.findByRole("button", { name: "Try again" });
    fail = false;
    await user.click(again);
    expect(await inside.findByRole("link", { name: /^Product 1/ })).toBeVisible();
  });

  it("shows the newest of all products, and the way to all of them", async () => {
    shop();
    renderApp("/categories?show=everything");
    const inside = within(await chosen("All products"));
    expect(await inside.findAllByRole("listitem")).toHaveLength(8);
    expect(inside.getByRole("link", { name: "See all" })).toHaveAttribute("href", "/products");
    expect(asked).toEqual(["null newest 8"]);
  });

  it("has the festival's gifts under the deals, on a page of their own", async () => {
    vi.setSystemTime(new Date("2026-12-20T06:00:00Z"));
    shop({ "GET /api/v1/festival/look": () => json({ look: "dashain" }) });
    renderApp("/categories");
    const gifts = await (await rail()).findByRole("link", { name: "Dashain gifts" });
    expect(gifts).toHaveAttribute("href", "/gifts/dashain");
    expect(texts((await rail()).getAllByRole("link")).slice(0, 3)).toEqual([
      "Deals",
      "Gifts",
      "Nepali Handicrafts",
    ]);
  });

  it("can be tried again when the categories do not arrive", async () => {
    let fail = true;
    shop({
      "GET /api/v1/categories": () => (fail ? problem(500, "server_error") : json(CATEGORIES)),
    });
    const user = userEvent.setup();
    renderApp("/categories");
    const again = await within(await screen.findByRole("alert")).findByRole("button", {
      name: "Try again",
    });
    fail = false;
    await user.click(again);
    expect(await chosen("Nepali Handicrafts")).toBeVisible();
  });
});
