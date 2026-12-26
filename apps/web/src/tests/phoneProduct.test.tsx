import { screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { json, mockApi } from "./mockApi";
import { renderApp } from "./renderApp";
import { windowOf } from "./windowOf";

/** The product page on a phone (DESIGN.md, Phones; R87): the photo comes first, from edge to edge,
 * then the price and the name. Nothing the computer's page says is lost. */
const photo = (n: number, extra = {}) => ({
  url: `https://img.test/${n}.jpg`,
  thumb: `https://img.test/${n}-small.jpg`,
  alt: `Khukuri from side ${n}`,
  credit_name: "Asha Photographer",
  credit_url: "https://unsplash.com/@asha",
  source: "unsplash",
  ...extra,
});
const PRODUCT = {
  id: "p1",
  slug: "khukuri",
  name_en: "Decorative Khukuri",
  name_ne: null,
  brand: "Dharan Works",
  description: null,
  category: { slug: "khukuri", name_en: "Khukuri", name_ne: null },
  parent_category: { slug: "handicrafts", name_en: "Nepali Handicrafts", name_ne: null },
  mrp_paisa: null,
  best_price_paisa: 250000,
  is_local_product: true,
  images: [photo(1), photo(2), photo(3, { credit_name: "Bikash Lens", source: "commons-exact" })],
  variants: [
    {
      id: "v1",
      sku: "SKU-1",
      attributes: {},
      offers: [
        {
          id: "o1",
          seller_id: "s1",
          seller_name: "Patan Mart",
          seller_verified: true,
          price_paisa: 250000,
          delivery_fee_paisa: 10000,
          landed_price_paisa: 260000,
          stock: 4,
          cod_available: true,
          delivery_days_min: 2,
          delivery_days_max: 3,
        },
      ],
    },
  ],
  price_history: [],
  lowest_in_30_days: false,
};

async function open(width: number, product: object = PRODUCT) {
  windowOf(width);
  mockApi({ "GET /api/v1/products/khukuri": () => json(product) });
  renderApp("/products/khukuri");
  return screen.findByRole("heading", { level: 1 });
}
const comesBefore = (first: Element, second: Element) =>
  !!(first.compareDocumentPosition(second) & Node.DOCUMENT_POSITION_FOLLOWING);
const photos = () => screen.getByRole("group", { name: "Product photos" });
const headline = () => screen.getAllByText("Rs. 2,600").find((el) => el.matches(".text-3xl"))!;

afterEach(() => vi.unstubAllGlobals());

describe("the product page on a phone", () => {
  it("shows the photo first, then the price, then the name", async () => {
    const name = await open(360);
    expect(comesBefore(photos(), headline())).toBe(true);
    expect(comesBefore(headline(), name)).toBe(true);
  });

  it("has share and heart on the photo", async () => {
    await open(360);
    const share = screen.getByRole("button", { name: /^Share/ });
    const heart = screen.getByRole("link", { name: /Sign in to save Decorative Khukuri/ });
    for (const button of [share, heart]) {
      expect(button.closest(".photo-actions")).not.toBeNull();
      expect(comesBefore(button, headline())).toBe(true);
    }
  });

  it("names every photographer once, under About this item", async () => {
    await open(360);
    const about = within(screen.getByRole("region", { name: "About this item" }));
    expect(screen.getAllByRole("link", { name: "Asha Photographer" })).toHaveLength(1);
    expect(about.getByRole("link", { name: "Asha Photographer" })).toBeVisible();
    expect(about.getByRole("link", { name: "Bikash Lens" })).toBeVisible();
  });

  it("names the photographer even when there is nothing else to say about the item", async () => {
    const bare = { ...PRODUCT, variants: [{ ...PRODUCT.variants[0], sku: null }] };
    await open(360, bare);
    const about = within(screen.getByRole("region", { name: "About this item" }));
    expect(about.getByRole("link", { name: "Asha Photographer" })).toBeVisible();
  });

  it("says on the photo itself when it only stands in for the item", async () => {
    await open(360);
    // Two of the three photos are stand-ins; the third shows the very product.
    expect(within(photos()).getAllByText("Illustrative photo")).toHaveLength(2);
  });

  it("has one link to the category below instead of the path above the photo", async () => {
    const name = await open(360);
    expect(screen.queryByRole("navigation", { name: "Breadcrumb" })).toBeNull();
    const more = screen.getByRole("link", { name: "See everything in Khukuri" });
    expect(more).toHaveAttribute("href", "/c/khukuri");
    expect(comesBefore(name, more)).toBe(true);
  });
});

describe("the product page on a computer", () => {
  it("keeps the path, the name above the price and the credit under the photo", async () => {
    const name = await open(1366);
    expect(screen.getByRole("navigation", { name: "Breadcrumb" })).toBeVisible();
    expect(comesBefore(name, headline())).toBe(true);
    const about = within(screen.getByRole("region", { name: "About this item" }));
    expect(about.queryByRole("link", { name: "Asha Photographer" })).toBeNull();
    expect(screen.getByRole("link", { name: "Asha Photographer" })).toBeVisible();
    expect(screen.queryByRole("link", { name: "See everything in Khukuri" })).toBeNull();
  });
});
