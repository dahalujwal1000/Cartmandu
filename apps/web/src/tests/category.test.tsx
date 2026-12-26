import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";

import { json, mockApi, problem } from "./mockApi";
import { renderApp } from "./renderApp";
import { windowOf } from "./windowOf";

/** Category pages and admin categories (Nepal roadmap N10). */

const product = (n: number, name: string) => ({
  id: `p${n}`,
  slug: `product-${n}`,
  name_en: name,
  name_ne: null,
  brand: null,
  category: { slug: "mens-fashion-footwear", name_en: "Footwear", name_ne: null },
  best_price_paisa: 100_000,
  mrp_paisa: null,
  offer_count: 1,
  in_stock: true,
  cod_available: true,
  image: null,
  rating_average: 4.5,
  rating_count: 3,
});

const deal = (n: number, name: string) => ({
  product: product(n, name),
  offer_id: `o${n}`,
  seller_name: "Patan Mart",
  price_paisa: 80_000,
  delivery_fee_paisa: 0,
  usual_price_paisa: 100_000,
  drop_percent: 20,
});

const FASHION = {
  category: {
    id: "c1",
    slug: "mens-fashion",
    name_en: "Men's Fashion",
    name_ne: "पुरुष फेसन",
    children: [
      { id: "c2", slug: "mens-fashion-footwear", name_en: "Footwear", name_ne: null, children: [] },
    ],
  },
  parent: null,
};

const CATEGORIES = [
  {
    id: "c1",
    slug: "mens-fashion",
    name_en: "Men's Fashion",
    name_ne: null,
    children: [],
  },
];

afterEach(() => {
  vi.unstubAllGlobals();
  document.cookie = "tcn_csrf=; expires=Thu, 01 Jan 1970 00:00:00 GMT; path=/";
});

describe("category page", () => {
  it("shows subcategories, deals, top rated and new arrivals in the category", async () => {
    const { requests } = mockApi({
      "GET /api/v1/categories/mens-fashion": () => json(FASHION),
      "GET /api/v1/products": (request) => {
        const sort = new URL(request.url).searchParams.get("sort");
        const item = sort === "rating" ? product(1, "Best Boot") : product(2, "New Sandal");
        return json({ items: [item], next_cursor: null });
      },
      "GET /api/v1/deals": () =>
        json({
          items: [deal(3, "Cheap Shoe"), ...[4, 5, 6].map((n) => deal(n, `Shoe ${n}`))],
          next_cursor: null,
        }),
    });
    renderApp("/c/mens-fashion");

    expect(await screen.findByRole("heading", { level: 1, name: "Men's Fashion" })).toBeVisible();
    expect(document.title).toBe("Men's Fashion · Cartmandu");
    expect(screen.getByRole("link", { name: "Footwear" })).toHaveAttribute(
      "href",
      "/c/mens-fashion-footwear",
    );
    const deals = await screen.findByRole("region", { name: "Real deals" });
    expect(await within(deals).findByText("Cheap Shoe")).toBeVisible();
    const top = screen.getByRole("region", { name: "Top rated" });
    expect(await within(top).findByText("Best Boot")).toBeVisible();
    expect(within(top).getByRole("link", { name: "View all" })).toHaveAttribute(
      "href",
      "/products?category=mens-fashion&sort=rating",
    );
    const fresh = screen.getByRole("region", { name: "New arrivals" });
    expect(await within(fresh).findByText("New Sandal")).toBeVisible();
    const asked = requests.map((r) => new URL(r.url));
    expect(
      asked.some(
        (u) => u.pathname === "/api/v1/deals" && u.searchParams.get("category") === "mens-fashion",
      ),
    ).toBe(true);
  });

  it("leads to the full list, sorted or ready to filter", async () => {
    mockApi({
      "GET /api/v1/categories/mens-fashion": () => json(FASHION),
      "GET /api/v1/categories": () => json([FASHION.category]),
      "GET /api/v1/products": () => json({ items: [product(1, "Best Boot")], next_cursor: null }),
    });
    const user = userEvent.setup();
    const view = renderApp("/c/mens-fashion");

    expect(await screen.findByRole("link", { name: "Filters" })).toHaveAttribute(
      "href",
      "/products?category=mens-fashion",
    );
    await user.selectOptions(screen.getByRole("combobox", { name: "Sort by" }), "price_asc");

    const { pathname, search } = view.router.state.location;
    expect(pathname + search).toBe("/products?category=mens-fashion&sort=price_asc");
  });

  it("puts everything first among the subcategories on a phone, in one row", async () => {
    windowOf(360);
    mockApi({
      "GET /api/v1/categories/mens-fashion": () => json(FASHION),
      "GET /api/v1/products": () => json({ items: [product(1, "Best Boot")], next_cursor: null }),
    });
    renderApp("/c/mens-fashion");
    const row = await screen.findByRole("navigation", { name: "In Men's Fashion" });
    const [everything, ...parts] = within(row).getAllByRole("link");
    expect(everything).toHaveAccessibleName("See everything in Men's Fashion");
    expect(everything).toHaveAttribute("href", "/products?category=mens-fashion");
    expect(parts.map((link) => link.textContent)).toEqual(["Footwear"]);
    expect(screen.getAllByRole("link", { name: /See everything/ })).toHaveLength(1);
    expect(within(row).getByRole("list")).toHaveClass("chip-row");
  });

  it("keeps everything beside the sorting on a computer", async () => {
    windowOf(1366);
    mockApi({ "GET /api/v1/categories/mens-fashion": () => json(FASHION) });
    renderApp("/c/mens-fashion");
    const row = await screen.findByRole("navigation", { name: "In Men's Fashion" });
    expect(within(row).getAllByRole("link")).toHaveLength(1);
    expect(screen.getByRole("link", { name: "See everything in Men's Fashion" })).toBeVisible();
  });

  it("opens the filters straight away on a phone, once", async () => {
    vi.stubGlobal("matchMedia", (query: string) => ({
      matches: query.includes("width <"),
      addEventListener: () => undefined,
      removeEventListener: () => undefined,
    }));
    mockApi({
      "GET /api/v1/categories/mens-fashion": () => json(FASHION),
      "GET /api/v1/products": () => json({ items: [product(1, "Best Boot")], next_cursor: null }),
    });
    const user = userEvent.setup();
    const view = renderApp("/c/mens-fashion");

    await user.click(await screen.findByRole("link", { name: "Filters" }));
    const drawer = await screen.findByRole("dialog", { name: "Filters" });
    await user.click(within(drawer).getByRole("button", { name: "Close" }));

    expect(screen.queryByRole("dialog")).toBeNull();
    // Coming back to this page later must not open it again.
    expect(view.router.state.location.state).toBeNull();
  });

  it("lets a few deals lead the category's own row instead of a half-empty one", async () => {
    mockApi({
      "GET /api/v1/categories/mens-fashion": () => json(FASHION),
      "GET /api/v1/deals": () => json({ items: [deal(1, "Sale boot")], next_cursor: null }),
      "GET /api/v1/products": () => json({ items: [product(2, "Top boot")], next_cursor: null }),
    });
    renderApp("/c/mens-fashion");

    const row = await screen.findByRole("region", { name: "Explore this category" });
    const cards = within(row).getAllByRole("listitem");
    expect(cards[0]).toHaveTextContent("Sale boot");
    expect(cards[0]).toHaveTextContent("Save Rs. 200");
    expect(cards[1]).toHaveTextContent("Top boot");
    expect(screen.queryByRole("region", { name: "Real deals" })).toBeNull();
  });

  it("excludes deals and already shown products from later sections", async () => {
    mockApi({
      "GET /api/v1/categories/mens-fashion": () => json(FASHION),
      "GET /api/v1/deals": () =>
        json({
          items: [
            {
              product: product(1, "Sale boot"),
              offer_id: "o1",
              seller_name: "Patan Mart",
              price_paisa: 80000,
              delivery_fee_paisa: 0,
              usual_price_paisa: 100000,
              drop_percent: 20,
            },
          ],
          next_cursor: null,
        }),
      "GET /api/v1/products": (req) =>
        json({
          items: [
            product(1, "Sale boot"),
            product(2, "Top boot"),
            ...(new URL(req.url).searchParams.get("sort") === "varied"
              ? [product(3, "Fresh boot")]
              : []),
          ],
          next_cursor: null,
        }),
    });
    renderApp("/c/mens-fashion");
    expect(await screen.findByRole("heading", { name: "Fresh boot" })).toBeVisible();
    expect(screen.getAllByRole("heading", { name: "Sale boot" })).toHaveLength(1);
    expect(screen.getAllByRole("heading", { name: "Top boot" })).toHaveLength(1);
    expect(
      within(screen.getByRole("region", { name: "New arrivals" })).getAllByRole("listitem"),
    ).toHaveLength(1);
  });

  it("omits an empty second section on a short catalogue", async () => {
    mockApi({
      "GET /api/v1/categories/mens-fashion": () => json(FASHION),
      "GET /api/v1/products": () => json({ items: [product(1, "Only boot")], next_cursor: null }),
    });
    renderApp("/c/mens-fashion");
    expect(await screen.findByRole("heading", { name: "Only boot" })).toBeVisible();
    expect(screen.queryByRole("region", { name: "New arrivals" })).toBeNull();
  });

  it("points to all categories when the category is unknown", async () => {
    mockApi({ "GET /api/v1/categories/nope": () => problem(404, "category_not_found") });
    renderApp("/c/nope");

    expect(await screen.findByText("We couldn't find that category.")).toBeVisible();
    expect(screen.getByRole("link", { name: "See all categories" })).toHaveAttribute(
      "href",
      "/products",
    );
  });

  it("is linked from the header category row", async () => {
    mockApi({ "GET /api/v1/categories": () => json(CATEGORIES) });
    renderApp("/");

    const nav = await screen.findByRole("navigation", { name: "Categories" });
    expect(await within(nav).findByRole("link", { name: "Men's Fashion" })).toHaveAttribute(
      "href",
      "/c/mens-fashion",
    );
  });
});

describe("categories in the header on a computer", () => {
  const entry = (slug: string, name_en: string, children: unknown[] = []) => ({
    slug,
    name_en,
    name_ne: null,
    children,
  });
  const BOOKS = entry("books-stationery", "Books & Stationery");

  function headerRow(path: string) {
    mockApi({
      "GET /api/v1/categories": () =>
        json([FASHION.category, entry("womens-fashion", "Women's Fashion"), BOOKS]),
      "GET /api/v1/categories/mens-fashion": () => json(FASHION),
      "GET /api/v1/categories/mens-fashion-footwear": () =>
        json({ category: FASHION.category.children[0], parent: FASHION.category }),
      "GET /api/v1/categories/books-stationery": () => json({ category: BOOKS, parent: null }),
    });
    renderApp(path);
    // The product list has its own "Categories" further down the page; the header's comes first.
    const [row] = screen.getAllByRole("navigation", { name: "Categories" });
    return within(row!); // getAllByRole throws when there is none
  }

  it("opens a menu with every category and gives focus back when it closes", async () => {
    const user = userEvent.setup();
    const button = headerRow("/deals").getByRole("button", { name: "All categories" });

    await user.click(button);

    const menu = within(screen.getByRole("dialog", { name: "All categories" }));
    expect(await menu.findByRole("link", { name: "Books & Stationery" })).toHaveAttribute(
      "href",
      "/c/books-stationery",
    );
    expect(menu.getByRole("link", { name: "All products" })).toHaveAttribute("href", "/products");
    await user.keyboard("{Escape}");
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(button).toHaveFocus();
  });

  it.each([
    ["its own page", "/c/mens-fashion"],
    ["a subcategory page", "/c/mens-fashion-footwear"],
    ["the product list", "/products?category=mens-fashion"],
  ])("marks the category you are in on %s", async (_place, path) => {
    const row = headerRow(path);

    expect(await row.findByRole("link", { name: "Men's Fashion", current: true })).toBeVisible();
    expect(row.getAllByRole("link", { current: true })).toHaveLength(1);
    expect(row.queryByRole("link", { name: "Books & Stationery" })).toBeNull();
  });

  it("marks no category on the full product list", async () => {
    const row = headerRow("/products");

    expect(await row.findByRole("link", { name: "Men's Fashion" })).toBeVisible();
    expect(row.queryByRole("link", { current: true })).toBeNull();
  });

  it("adds a category to the row while you are in it, and marks it in the menu", async () => {
    const user = userEvent.setup();
    const row = headerRow("/c/books-stationery");

    expect(
      await row.findByRole("link", { name: "Books & Stationery", current: true }),
    ).toHaveAttribute("href", "/c/books-stationery");

    await user.click(row.getByRole("button", { name: "All categories" }));
    const menu = within(screen.getByRole("dialog", { name: "All categories" }));
    expect(menu.getByRole("link", { current: true })).toHaveTextContent("Books & Stationery");
  });
});

const ADMIN = {
  id: "a1",
  email: "admin@example.com",
  full_name: "Asha Admin",
  role: "admin",
  is_guest: false,
  seller_profile: null,
};
const ROWS = [
  {
    id: "c1",
    slug: "mens-fashion",
    name_en: "Men's Fashion",
    name_ne: null,
    parent_slug: null,
    sort_order: 10,
    is_hidden: false,
    product_count: 0,
  },
  {
    id: "c2",
    slug: "mens-fashion-footwear",
    name_en: "Footwear",
    name_ne: null,
    parent_slug: "mens-fashion",
    sort_order: 10,
    is_hidden: false,
    product_count: 4,
  },
  {
    id: "c3",
    slug: "kitchen",
    name_en: "Kitchen",
    name_ne: null,
    parent_slug: null,
    sort_order: 20,
    is_hidden: false,
    product_count: 0,
  },
];

function admin(extra: Parameters<typeof mockApi>[0] = {}) {
  document.cookie = "tcn_csrf=csrf-token-123; path=/";
  return mockApi({
    "GET /api/v1/auth/me": () => json(ADMIN),
    "GET /api/v1/admin/overview": () =>
      json({ pending_sellers: 0, disputes: 0, flagged_orders: 0, held_reviews: 0 }),
    "GET /api/v1/admin/categories": () => json(ROWS),
    ...extra,
  });
}

async function rowFor(name: string) {
  const table = await screen.findByRole("table", { name: "Categories" });
  return within(table)
    .getAllByRole("row")
    .find((r) => within(r).queryByRole("textbox", { name: `English name of ${name}` }))!;
}

describe("admin categories", () => {
  it("hides a category", async () => {
    const { requests } = admin({
      "PATCH /api/v1/admin/categories/c2": () => json({ ...ROWS[1], is_hidden: true }),
    });
    const user = userEvent.setup();
    renderApp("/admin/categories");

    // Groups start closed; opening one shows its subcategories.
    await screen.findByRole("textbox", { name: "English name of Men's Fashion" });
    expect(screen.queryByRole("textbox", { name: "English name of Footwear" })).toBeNull();
    expect(await rowFor("Men's Fashion")).toHaveTextContent("4 products");
    await user.click(screen.getByRole("button", { name: "1 subcategory of Men's Fashion" }));
    const row = await rowFor("Footwear");
    expect(row).toHaveTextContent("4 products");
    await user.click(within(row).getByRole("button", { name: "Hide Footwear" }));

    await waitFor(() => expect(requests.some((r) => r.method === "PATCH")).toBe(true));
    expect(await requests.find((r) => r.method === "PATCH")!.json()).toEqual({ is_hidden: true });
  });

  it("renames a category in English and Nepali", async () => {
    const { requests } = admin({
      "PATCH /api/v1/admin/categories/c3": () =>
        json({ ...ROWS[2], name_en: "Kitchen & Dining", name_ne: "भान्सा" }),
    });
    const user = userEvent.setup();
    renderApp("/admin/categories");

    const row = await rowFor("Kitchen");
    const en = within(row).getByRole("textbox", { name: "English name of Kitchen" });
    await user.clear(en);
    await user.type(en, "Kitchen & Dining");
    await user.type(within(row).getByRole("textbox", { name: "Nepali name of Kitchen" }), "भान्सा");
    await user.click(within(row).getByRole("button", { name: "Save Kitchen" }));

    await waitFor(() => expect(requests.some((r) => r.method === "PATCH")).toBe(true));
    expect(await requests.find((r) => r.method === "PATCH")!.json()).toEqual({
      name_en: "Kitchen & Dining",
      name_ne: "भान्सा",
    });
  });

  it("moves a top-level category up among its siblings", async () => {
    const { requests } = admin({
      "POST /api/v1/admin/categories/reorder": () => json(ROWS),
    });
    const user = userEvent.setup();
    renderApp("/admin/categories");

    const row = await rowFor("Kitchen");
    await user.click(within(row).getByRole("button", { name: "Move Kitchen up" }));

    await waitFor(() => expect(requests.some((r) => r.method === "POST")).toBe(true));
    expect(await requests.find((r) => r.method === "POST")!.json()).toEqual({ ids: ["c3", "c1"] });
  });

  it("finds a subcategory by name and offers no Delete while it has products", async () => {
    admin();
    const user = userEvent.setup();
    renderApp("/admin/categories");

    await user.type(await screen.findByRole("searchbox", { name: "Find a category" }), "foot");

    const row = await rowFor("Footwear");
    expect(within(row).queryByRole("button", { name: "Delete Footwear" })).toBeNull();
    expect(screen.queryByRole("textbox", { name: "English name of Kitchen" })).toBeNull();
  });

  it("deletes only on a second tap and explains a refusal", async () => {
    const { requests } = admin({
      "DELETE /api/v1/admin/categories/c3": () => problem(409, "category_in_use"),
    });
    const user = userEvent.setup();
    renderApp("/admin/categories");

    const row = await rowFor("Kitchen");
    await user.click(within(row).getByRole("button", { name: "Delete Kitchen" }));
    expect(requests.some((r) => r.method === "DELETE")).toBe(false);
    await user.click(within(row).getByRole("button", { name: "Really delete?" }));

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "This category still has products or subcategories. Hide it instead.",
    );
  });

  it("creates a subcategory", async () => {
    const { requests } = admin({
      "POST /api/v1/admin/categories": () =>
        json({ ...ROWS[1], id: "c9", slug: "kitchen-rice-cookers", name_en: "Rice Cookers" }, 201),
    });
    const user = userEvent.setup();
    renderApp("/admin/categories");

    await user.type(await screen.findByRole("textbox", { name: "Name (English)" }), "Rice Cookers");
    await user.selectOptions(screen.getByRole("combobox", { name: "Under" }), "kitchen");
    await user.click(screen.getByRole("button", { name: "Add category" }));

    await waitFor(() => expect(requests.some((r) => r.method === "POST")).toBe(true));
    expect(await requests.find((r) => r.method === "POST")!.json()).toEqual({
      name_en: "Rice Cookers",
      name_ne: null,
      parent_slug: "kitchen",
    });
    expect(await screen.findByText("Added Rice Cookers.")).toBeVisible();
  });
});
