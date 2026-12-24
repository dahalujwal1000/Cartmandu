import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it } from "vitest";

import { EMPTY_CART, json, mockApi, problem } from "./mockApi";
import { renderApp } from "./renderApp";

afterEach(() => {
  window.localStorage.clear();
  document.cookie = "tcn_csrf=; expires=Thu, 01 Jan 1970 00:00:00 GMT; path=/";
});

const KITCHEN = { slug: "kitchen", name_en: "Kitchen", name_ne: null };

const card = (slug: string, name: string) => ({
  id: slug,
  slug,
  name_en: name,
  name_ne: null,
  brand: null,
  category: KITCHEN,
  best_price_paisa: 100000,
  mrp_paisa: null,
  offer_count: 1,
  in_stock: true,
  cod_available: true,
  image: null,
});

const offer = (id: string, price: number) => ({
  id,
  seller_id: "sa",
  seller_name: "Patan Mart",
  seller_verified: true,
  seller_slug: "patan-mart",
  price_paisa: price,
  delivery_fee_paisa: 10000,
  landed_price_paisa: price + 10000,
  stock: 5,
  cod_available: true,
  delivery_days_min: 1,
  delivery_days_max: 2,
  sale_price_paisa: null,
  sale: null,
});

const KETTLE = {
  ...card("kettle", "Electric Kettle"),
  description: null,
  colour: null,
  material: null,
  parent_category: null,
  is_local_product: false,
  images: [],
  variants: [{ id: "v1", sku: "K", attributes: {}, offers: [offer("o-kettle", 200000)] }],
  price_history: [],
  lowest_in_30_days: false,
};

const TEA = {
  product: card("tea", "Ilam Tea"),
  reason: "goes_with",
  offer_id: "o-tea",
  seller_id: "sa",
  price_paisa: 50000,
  delivery_fee_paisa: 10000,
};
const CUPS = {
  product: card("cups", "Glass Mugs"),
  reason: "goes_with",
  offer_id: "o-cups",
  seller_id: "sb",
  price_paisa: 30000,
  delivery_fee_paisa: 5000,
};

const NO_PICKS = { items: [], fallback: false, model_version: null };
type Routes = Parameters<typeof mockApi>[0];

function openKettle(companions: object[], routes: Routes = {}) {
  document.cookie = "tcn_csrf=csrf-token-123; path=/";
  const api = mockApi({
    "GET /api/v1/products/kettle": () => json(KETTLE),
    "GET /api/v1/products/kettle/recommendations": () => json(NO_PICKS),
    "GET /api/v1/products/kettle/reviews": () => json({ items: [], total: 0, next_offset: null }),
    "GET /api/v1/products/kettle/together": () => json({ items: companions }),
    "POST /api/v1/cart/items": () => json({ ...EMPTY_CART, item_count: 1 }, 201),
    ...routes,
  });
  renderApp("/products/kettle");
  return api;
}

const added = async (requests: Request[]) => {
  const posts = requests.filter((r) => r.method === "POST" && r.url.endsWith("/cart/items"));
  const bodies = (await Promise.all(posts.map((r) => r.json()))) as { offer_id: string }[];
  return bodies.map((b) => b.offer_id);
};

describe("what goes with a product", () => {
  it("adds all of them with one button, for one total with delivery", async () => {
    const { requests } = openKettle([TEA, CUPS]);

    const box = await screen.findByRole("region", { name: "Goes well with this" });
    // 2,000 + 500 + 300, and two parcels: 100 from one shop, 50 from the other
    expect(within(box).getByText("Rs. 2,950")).toBeVisible();
    expect(within(box).getByText("Rs. 2,800 for the items + Rs. 150 delivery")).toBeVisible();
    await userEvent.click(within(box).getByRole("button", { name: "Add all 3 to cart" }));

    expect(await within(box).findByText("Added to your cart.")).toBeVisible();
    expect(within(box).getByRole("link", { name: "View cart" })).toHaveAttribute("href", "/cart");
    expect(await added(requests)).toEqual(["o-kettle", "o-tea", "o-cups"]);
  });

  it("leaves out what the buyer unticks", async () => {
    const { requests } = openKettle([TEA, CUPS]);
    const box = await screen.findByRole("region", { name: "Goes well with this" });

    await userEvent.click(within(box).getByRole("checkbox", { name: /Glass Mugs/ }));

    expect(within(box).getByText("Rs. 2,600")).toBeVisible();
    expect(within(box).getByText("Both come from Patan Mart in one parcel.")).toBeVisible();
    await userEvent.click(within(box).getByRole("button", { name: "Add both to cart" }));
    await within(box).findByText("Added to your cart.");
    expect(await added(requests)).toEqual(["o-kettle", "o-tea"]);
  });

  it("says often bought together only when buyers really did", async () => {
    openKettle([{ ...TEA, reason: "bought_together" }]);
    expect(await screen.findByRole("region", { name: "Often bought together" })).toBeVisible();
  });

  it("names what could not be added", async () => {
    openKettle([TEA], {
      "POST /api/v1/cart/items": async (request) => {
        const { offer_id } = (await request.json()) as { offer_id: string };
        return offer_id === "o-tea"
          ? problem(409, "insufficient_stock")
          : json({ ...EMPTY_CART, item_count: 1 }, 201);
      },
    });
    const box = await screen.findByRole("region", { name: "Goes well with this" });

    await userEvent.click(within(box).getByRole("button", { name: "Add both to cart" }));

    const alert = await within(box).findByRole("alert");
    expect(alert).toHaveTextContent("Ilam Tea could not be added.");
  });

  it("asks for the size first when the product has sizes", async () => {
    const size = (value: string) => ({
      id: `v-${value}`,
      sku: value,
      attributes: { size: value },
      offers: [offer(`o-${value}`, 200000)],
    });
    const { requests } = openKettle([TEA], {
      "GET /api/v1/products/kettle": () => json({ ...KETTLE, variants: [size("M"), size("L")] }),
    });
    const box = await screen.findByRole("region", { name: "Goes well with this" });

    await userEvent.click(within(box).getByRole("button", { name: "Add both to cart" }));

    await waitFor(() => expect(screen.getByRole("radio", { name: /M/ })).toHaveFocus());
    expect(await added(requests)).toEqual([]);
  });

  it("shows nothing when nothing goes with it", async () => {
    openKettle([]);
    await screen.findByRole("heading", { name: "Electric Kettle" });
    await waitFor(() =>
      expect(screen.queryByRole("region", { name: "Goes well with this" })).toBeNull(),
    );
  });
});
