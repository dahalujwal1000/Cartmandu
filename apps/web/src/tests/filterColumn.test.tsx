import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";

import { json, mockApi } from "./mockApi";
import { renderApp } from "./renderApp";

/** The filters at the side: the same on search and category pages, without dead ends. */

const category = (slug: string, name: string, children: unknown[] = []) => ({
  id: slug,
  slug,
  name_en: name,
  name_ne: null,
  children,
});
const LAPTOPS = category("tech-laptops", "Laptops");
const PHONES = category("tech-phones", "Phones");
const TECH = category("tech", "Tech", [LAPTOPS, PHONES]);
const TREE = [TECH, category("books", "Books"), category("fashion", "Fashion")];

const LAPTOP = {
  id: "p1",
  slug: "laptop",
  name_en: "Laptop 14",
  name_ne: null,
  brand: "Acer",
  category: { slug: "tech-laptops", name_en: "Laptops", name_ne: null },
  best_price_paisa: 7_000_000,
  mrp_paisa: null,
  offer_count: 1,
  in_stock: true,
  cod_available: true,
  image: null,
  rating_average: null,
  rating_count: 0,
};
const results = (categories: string[]) => () =>
  json({
    items: categories.length ? [LAPTOP] : [],
    next_cursor: null,
    brands: [{ brand: "Acer", count: 1 }],
    categories,
  });

const categoryLinks = async () => {
  const nav = within(await screen.findByRole("complementary", { name: "Filters" })).getByRole(
    "navigation",
  );
  return within(nav)
    .getAllByRole("link")
    .map((link) => link.textContent);
};

describe("the categories beside a search", () => {
  it("are only those with something found", async () => {
    mockApi({
      "GET /api/v1/categories": () => json(TREE),
      "GET /api/v1/products": results(["tech", "tech-laptops"]),
    });
    renderApp("/products?q=laptop");

    await screen.findByText("Laptop 14");
    expect(await categoryLinks()).toEqual(["All", "Tech"]);
  });

  it("keep the chosen one, also with nothing found in it", async () => {
    mockApi({
      "GET /api/v1/categories": () => json(TREE),
      "GET /api/v1/products": results(["tech", "tech-laptops"]),
    });
    renderApp("/products?q=laptop&category=tech-phones");

    await waitFor(async () =>
      expect(await categoryLinks()).toEqual(["All", "Tech", "Laptops", "Phones"]),
    );
  });

  it("do not list everything first and then take most of it away", async () => {
    let answer = () => {};
    const found = new Promise<void>((resolve) => (answer = resolve));
    mockApi({
      "GET /api/v1/categories": () => json(TREE),
      "GET /api/v1/products": () => found.then(results(["books"])),
    });
    renderApp("/products?q=laptop");

    expect(await categoryLinks()).toEqual(["All"]);
    answer();
    await waitFor(async () => expect(await categoryLinks()).toEqual(["All", "Books"]));
  });
});

describe("a category page", () => {
  const page = (own: unknown, parent: unknown = null) => ({
    "GET /api/v1/categories": () => json(TREE),
    "GET /api/v1/categories/tech": () => json({ category: own, parent }),
    "GET /api/v1/categories/tech-laptops": () => json({ category: own, parent }),
    "GET /api/v1/products": results(["tech", "tech-laptops", "books"]),
  });

  it("has the filters of the list, and leads to the list with them on", async () => {
    mockApi(page(TECH));
    const user = userEvent.setup();
    const { router } = renderApp("/c/tech");

    await user.type(await screen.findByRole("spinbutton", { name: /min/i }), "500");
    await user.click(screen.getByRole("button", { name: "Apply" }));

    const { pathname, search } = router.state.location;
    expect(pathname + search).toBe("/products?category=tech&min=500");
  });

  it("filters by brand in one press", async () => {
    mockApi(page(TECH));
    const user = userEvent.setup();
    const { router } = renderApp("/c/tech");

    await user.click(await screen.findByText("Brand", { selector: "summary" }));
    await user.click(screen.getByRole("checkbox", { name: /Acer/ }));

    const { pathname, search } = router.state.location;
    expect(pathname + search).toBe("/products?category=tech&brand=Acer");
  });

  it("leads to other category pages, and a subcategory to its neighbours", async () => {
    mockApi(page(LAPTOPS, { slug: "tech", name_en: "Tech", name_ne: null }));
    renderApp("/c/tech-laptops");

    await waitFor(async () =>
      expect(await categoryLinks()).toEqual(["All", "Tech", "Books", "Laptops"]),
    );
    const nav = within(screen.getByRole("complementary", { name: "Filters" }));
    expect(nav.getByRole("link", { name: "Books" })).toHaveAttribute("href", "/c/books");
    expect(nav.getByRole("link", { name: "Laptops" })).toHaveAttribute("aria-current", "page");
  });
});
