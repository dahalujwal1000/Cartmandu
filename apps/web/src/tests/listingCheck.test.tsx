import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { json, mockApi } from "./mockApi";
import { renderApp } from "./renderApp";

/** What a seller's product still lacks, and products that the shop may have already. */

beforeEach(() => {
  document.cookie = "tcn_csrf=csrf-token-123; path=/";
});
afterEach(() => {
  document.cookie = "tcn_csrf=; expires=Thu, 01 Jan 1970 00:00:00 GMT; path=/";
  localStorage.clear();
  sessionStorage.clear();
});

const SELLER = {
  id: "u1",
  email: "sa@example.com",
  full_name: "Sita Shrestha",
  role: "seller",
  is_guest: false,
  seller_profile: { business_name: "Patan Mart", verification_status: "verified" },
};
const NOTEBOOK = {
  offer_id: "of1",
  product_slug: "lokta-notebook",
  name_en: "Lokta notebook",
  name_ne: null,
  brand: null,
  sku: "K-1",
  variant_attributes: {},
  category_slug: "home",
  image: null,
  mrp_paisa: null,
  price_paisa: 45000,
  delivery_fee_paisa: 0,
  stock: 12,
  cod_available: true,
  delivery_days_min: 2,
  delivery_days_max: 4,
  is_active: true,
  low_stock: false,
  updated_at: "2026-12-08T06:00:00Z",
  photos: [],
  can_edit_photos: true,
  can_add_sizes: true,
  to_add: ["photos", "description", "name_ne"],
};
const PRODUCT = {
  id: "p1",
  slug: "lokta-notebook",
  name_en: "Lokta notebook",
  name_ne: null,
  brand: null,
  description: null,
  category: { slug: "home", name_en: "Home", name_ne: null },
  parent_category: null,
  mrp_paisa: null,
  best_price_paisa: 45000,
  is_local_product: false,
  images: [],
  variants: [],
  price_history: [],
  lowest_in_30_days: false,
  rating_count: 0,
};
const CARD = {
  id: "p2",
  slug: "goldstar-g10",
  name_en: "Goldstar G10 Sports Shoes",
  name_ne: null,
  brand: "Goldstar",
  category: { slug: "shoes", name_en: "Shoes", name_ne: null },
  best_price_paisa: 185000,
  mrp_paisa: null,
  offer_count: 3,
  in_stock: true,
  cod_available: true,
  image: null,
  rating_average: null,
  rating_count: 0,
  yours: false,
};

function shop(toImprove: number, routes: Parameters<typeof mockApi>[0] = {}) {
  return mockApi({
    "GET /api/v1/auth/me": () => json(SELLER),
    "GET /api/v1/seller/dashboard": () => json({ restock_alerts: 0 }),
    "GET /api/v1/seller/products": (request) => {
      const lacking = new URL(request.url).searchParams.get("view") === "to_improve";
      const items = lacking && toImprove === 0 ? [] : [NOTEBOOK];
      return json({
        items,
        total: items.length,
        counts: { all: 1, low_stock: 0, hidden: 0, to_improve: toImprove },
        next_offset: null,
      });
    },
    "GET /api/v1/products/lokta-notebook": () => json(PRODUCT),
    "GET /api/v1/categories": () =>
      json([{ id: "c1", slug: "home", name_en: "Home", name_ne: null, product_count: 3 }]),
    ...routes,
  });
}
const similar = (...found: object[]) => ({
  "GET /api/v1/seller/products/similar": () => json(found),
});

describe("products that lack something", () => {
  it("have a view of their own, which says what to add", async () => {
    shop(1);
    const user = userEvent.setup();
    renderApp("/seller/products");

    // The whole list stays short: it only counts them.
    await screen.findByRole("heading", { name: "Lokta notebook" });
    expect(screen.queryByRole("button", { name: /^Add photos/ })).not.toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "To improve 1" }));

    expect(await screen.findByText(/At least 3 photos/)).toBeVisible();
    await user.click(await screen.findByRole("button", { name: "Add photos Lokta notebook" }));
    expect(await screen.findByRole("button", { name: "Save photos" })).toBeVisible();
  });

  it("open the details at the field that is missing", async () => {
    shop(1);
    const user = userEvent.setup();
    renderApp("/seller/products?view=to_improve");

    await user.click(await screen.findByRole("button", { name: /^Add a Nepali name/ }));
    expect(await screen.findByLabelText("Name in Nepali (optional)")).toHaveFocus();
    await user.click(screen.getByRole("button", { name: "Cancel" }));
    await user.click(screen.getByRole("button", { name: /^Describe it in more detail/ }));
    expect(await screen.findByLabelText("Description (optional)")).toHaveFocus();
  });

  it("are not mentioned when there are none", async () => {
    shop(0);
    renderApp("/seller/products");

    await screen.findByRole("heading", { name: "Lokta notebook" });
    expect(screen.queryByRole("button", { name: /^To improve/ })).not.toBeInTheDocument();
  });

  it("are all complete once the last one is", async () => {
    shop(0);
    renderApp("/seller/products?view=to_improve");

    expect(await screen.findByText("Nothing is missing.")).toBeVisible();
    expect(screen.getByRole("button", { name: "To improve 0" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
  });
});

describe("a product that was just added", () => {
  const add = async (user: ReturnType<typeof userEvent.setup>) => {
    await user.type(await screen.findByLabelText("Name in English"), "Lokta notebook");
    await user.selectOptions(await screen.findByLabelText("Category"), "home");
    await user.type(screen.getByLabelText("Price (Rs)"), "450");
    await user.type(screen.getByLabelText("Stock"), "12");
    await user.click(screen.getByRole("button", { name: "Put on sale" }));
  };

  it("leads to what it still lacks", async () => {
    const { requests } = shop(1, {
      "POST /api/v1/seller/products": () => json(NOTEBOOK, 201),
      ...similar(),
    });
    const user = userEvent.setup();
    renderApp("/seller/products/new");

    await add(user);
    expect(await screen.findByText("Lokta notebook is on sale now.")).toBeVisible();
    await user.click(screen.getByRole("button", { name: "Add what is missing" }));

    expect(await screen.findByRole("button", { name: /^Add photos/ })).toBeVisible();
    const asked = new URL(requests.at(-1)!.url).searchParams;
    expect([asked.get("view"), asked.get("q")]).toEqual(["to_improve", "Lokta notebook"]);
  });

  it("is only announced when it has everything", async () => {
    shop(0, {
      "POST /api/v1/seller/products": () => json({ ...NOTEBOOK, to_add: [] }, 201),
      ...similar(),
    });
    const user = userEvent.setup();
    renderApp("/seller/products/new");

    await add(user);

    expect(await screen.findByText("Lokta notebook is on sale now.")).toBeVisible();
    expect(screen.queryByRole("button", { name: "Add what is missing" })).not.toBeInTheDocument();
  });
});

describe("a new product that the shop may have already", () => {
  it("shows what has nearly the same name, to sell that too", async () => {
    const { requests } = shop(0, similar(CARD));
    const user = userEvent.setup();
    renderApp("/seller/products/new");

    await user.type(await screen.findByLabelText("Name in English"), "goldstar g10");

    const box = await screen.findByRole("region", { name: "Is it one of these?" });
    const link = within(box).getByRole("link", { name: /Goldstar G10 Sports Shoes/ });
    expect(link).toHaveAttribute("href", "/seller/products/sell/goldstar-g10");
    expect(link).toHaveTextContent("Sell this too");
    // One question for the whole name, not one for each letter.
    const asked = requests.filter((r) => r.url.includes("/similar"));
    expect(asked.map((r) => new URL(r.url).searchParams.get("name"))).toEqual(["goldstar g10"]);
  });

  it("goes on when the seller says that theirs is different", async () => {
    shop(0, similar(CARD));
    const user = userEvent.setup();
    renderApp("/seller/products/new");
    const name = await screen.findByLabelText("Name in English");

    await user.type(name, "goldstar g10");
    await user.click(await screen.findByRole("button", { name: "No, mine is different" }));
    expect(screen.queryByRole("region", { name: /one of these/ })).not.toBeInTheDocument();
    expect(name).toHaveFocus();

    await user.type(name, " black");
    await new Promise((later) => setTimeout(later, 700));
    expect(screen.queryByRole("region", { name: /one of these/ })).not.toBeInTheDocument();
  });

  it("leads to the seller's own listing if they sell it already", async () => {
    shop(0, similar({ ...CARD, yours: true }));
    const user = userEvent.setup();
    renderApp("/seller/products/new");

    await user.type(await screen.findByLabelText("Name in English"), "goldstar g10");

    const link = await screen.findByRole("link", { name: /Goldstar G10 Sports Shoes/ });
    expect(link).toHaveTextContent("You sell this already");
    expect(link).toHaveAttribute("href", "/seller/products?q=Goldstar%20G10%20Sports%20Shoes");
  });

  it("asks nothing for a name of one or two letters", async () => {
    const { requests } = shop(0, similar(CARD));
    const user = userEvent.setup();
    renderApp("/seller/products/new");

    await user.type(await screen.findByLabelText("Name in English"), "go");
    await new Promise((later) => setTimeout(later, 700));

    await waitFor(() => expect(requests.some((r) => r.url.includes("/similar"))).toBe(false));
  });
});
