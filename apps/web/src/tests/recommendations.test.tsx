import { screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { rememberViewed, recentlyViewed } from "../features/recommendations/api";
import i18n from "../i18n";
import { json, mockApi } from "./mockApi";
import { renderApp } from "./renderApp";

beforeEach(() => {
  window.localStorage.clear();
});

afterEach(async () => {
  document.cookie = "tcn_csrf=; expires=Thu, 01 Jan 1970 00:00:00 GMT; path=/";
  await i18n.changeLanguage("en");
});

const SHOES = { slug: "mens-fashion-footwear", name_en: "Footwear", name_ne: "जुत्ता" };

function card(n: number, category = SHOES) {
  return {
    id: `p${n}`,
    slug: `item-${n}`,
    name_en: `Item ${n}`,
    name_ne: null,
    brand: "Goldstar",
    category,
    best_price_paisa: 250000,
    mrp_paisa: null,
    offer_count: 1,
    in_stock: true,
    cod_available: true,
    image: null,
  };
}

const RUNNER = { slug: "item-1", name_en: "Item 1", name_ne: "जुत्ता" };

const DETAIL = {
  ...card(1),
  description: null,
  colour: null,
  material: null,
  parent_category: { slug: "mens-fashion", name_en: "Men's Fashion", name_ne: null },
  is_local_product: false,
  images: [],
  variants: [],
  price_history: [],
  lowest_in_30_days: false,
};

const BUYER = {
  id: "u1",
  email: "buyer@example.com",
  full_name: "Demo Buyer",
  role: "buyer",
};

describe("recommendations on a product page", () => {
  it("shows what goes with the product and why, and remembers the visit", async () => {
    mockApi({
      "GET /api/v1/products/item-1": () => json(DETAIL),
      "GET /api/v1/products/item-1/recommendations": () =>
        json({
          items: [
            { product: card(2), reason: "chosen_together", because: RUNNER },
            { product: card(3), reason: "similar", because: RUNNER },
            { product: card(4), reason: "more_in_category", because: null },
          ],
          fallback: false,
          model_version: "recommender-1.0.0-test",
        }),
    });
    renderApp("/products/item-1");

    const row = await screen.findByRole("region", { name: "You may also like" });
    const [first, second, third, ...rest] = within(row).getAllByRole("listitem");
    expect(rest).toHaveLength(0);
    expect(within(first!).getByText("Often chosen together")).toBeInTheDocument();
    expect(within(second!).getByText("Similar item")).toBeInTheDocument();
    expect(within(third!).getByText("More in Footwear")).toBeInTheDocument();
    await waitFor(() => expect(recentlyViewed()).toEqual(["item-1"]));
  });

  it("shows nothing when there is nothing to recommend", async () => {
    mockApi({
      "GET /api/v1/products/item-1": () => json(DETAIL),
      "GET /api/v1/products/item-1/recommendations": () =>
        json({ items: [], fallback: true, model_version: null }),
    });
    renderApp("/products/item-1");
    await screen.findByRole("heading", { level: 1, name: "Item 1" });
    expect(screen.queryByRole("region", { name: "You may also like" })).not.toBeInTheDocument();
  });
});

describe("picked for you on the home page", () => {
  it("links back to products viewed in this browser", async () => {
    rememberViewed("item-1");
    mockApi({ "GET /api/v1/products/item-1": () => json(DETAIL) });
    renderApp("/");
    const section = await screen.findByRole("region", { name: "Recently viewed" });
    expect(within(section).getByRole("link", { name: /Item 1/ })).toHaveAttribute(
      "href",
      "/products/item-1",
    );
  });
  it("sends recently viewed products and names the product behind each pick", async () => {
    rememberViewed("item-9");
    rememberViewed("item-1");
    const { requests } = mockApi({
      "GET /api/v1/recommendations": () =>
        json({
          items: [
            { product: card(2), reason: "chosen_together", because: RUNNER },
            { product: card(3), reason: "new_arrival", because: null },
          ],
          fallback: false,
          model_version: "recommender-1.0.0-test",
        }),
    });
    renderApp("/");

    const row = await screen.findByRole("region", { name: "Picked for you" });
    expect(within(row).getByText("Often chosen with Item 1")).toBeInTheDocument();
    expect(within(row).getByText("New on Cartmandu")).toBeInTheDocument();
    const asked = requests.find((r) => new URL(r.url).pathname === "/api/v1/recommendations");
    expect(new URL(asked!.url).searchParams.getAll("seen")).toEqual(["item-1", "item-9"]);
  });

  it("is in Nepali too", async () => {
    await i18n.changeLanguage("ne");
    mockApi({
      "GET /api/v1/recommendations": () =>
        json({
          items: [{ product: card(2), reason: "similar", because: RUNNER }],
          fallback: false,
          model_version: "recommender-1.0.0-test",
        }),
    });
    renderApp("/");
    const row = await screen.findByRole("region", { name: "तपाईंका लागि छानिएका" });
    expect(within(row).getByText("Item 1 जस्तै")).toBeInTheDocument();
  });

  it("stays hidden when the list would only repeat new arrivals", async () => {
    const { requests } = mockApi({
      "GET /api/v1/recommendations": () =>
        json({
          items: [{ product: card(2), reason: "new_arrival", because: null }],
          fallback: false,
          model_version: null,
        }),
    });
    renderApp("/");
    await waitFor(() =>
      expect(requests.some((r) => new URL(r.url).pathname === "/api/v1/recommendations")).toBe(
        true,
      ),
    );
    expect(screen.queryByRole("region", { name: "Picked for you" })).not.toBeInTheDocument();
  });

  it("is not asked for when a seller is signed in", async () => {
    document.cookie = "tcn_csrf=csrf-token-123; path=/";
    const { requests } = mockApi({
      "GET /api/v1/auth/me": () => json({ ...BUYER, role: "seller" }),
    });
    renderApp("/");
    await screen.findByRole("heading", { name: "New arrivals" });
    await waitFor(() =>
      expect(requests.some((r) => new URL(r.url).pathname === "/api/v1/auth/me")).toBe(true),
    );
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(requests.some((r) => new URL(r.url).pathname === "/api/v1/recommendations")).toBe(false);
  });
});

describe("recently viewed", () => {
  it("keeps the newest 20, without repeats, and ignores anything odd in storage", () => {
    for (let n = 0; n < 25; n++) rememberViewed(`item-${n}`);
    rememberViewed("item-20");
    const seen = recentlyViewed();
    expect(seen).toHaveLength(20);
    expect(seen[0]).toBe("item-20");
    expect(new Set(seen).size).toBe(20);

    window.localStorage.setItem("cartmandu.recentlyViewed", '["ok-1", 5, "Bad Slug"]');
    expect(recentlyViewed()).toEqual(["ok-1"]);
    window.localStorage.setItem("cartmandu.recentlyViewed", "not json");
    expect(recentlyViewed()).toEqual([]);
  });
});
