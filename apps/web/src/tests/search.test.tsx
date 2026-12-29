import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";

import i18n from "../i18n";
import { json, mockApi, problem } from "./mockApi";
import { renderApp } from "./renderApp";

afterEach(async () => {
  await i18n.changeLanguage("en");
});

const SUGGEST = {
  query: "juta",
  categories: [{ slug: "mens-fashion-footwear", name_en: "Footwear", name_ne: null }],
  products: [
    {
      slug: "goldstar-g10",
      name_en: "Goldstar G10 Sports Shoes",
      category: { slug: "mens-fashion-footwear", name_en: "Footwear", name_ne: null },
      best_price_paisa: 172000,
      image: null,
    },
  ],
};

function card(n: number) {
  return {
    id: `p${n}`,
    slug: `shoe-${n}`,
    name_en: `Shoe ${n}`,
    name_ne: "जुत्ता",
    brand: null,
    category: { slug: "mens-fashion-footwear", name_en: "Footwear", name_ne: null },
    best_price_paisa: 100000,
    mrp_paisa: null,
    offer_count: 1,
    in_stock: true,
    cod_available: true,
    image: null,
  };
}

const searchBox = () => screen.getByRole("combobox", { name: "Search products" });
// Scoped to the suggestions list: the language switcher has options too.
const suggestions = async () =>
  within(await screen.findByRole("listbox", { name: "Suggestions" })).findAllByRole("option");
const currentOptions = () =>
  within(screen.getByRole("listbox", { name: "Suggestions", hidden: true })).queryAllByRole(
    "option",
    {
      hidden: true,
    },
  );

describe("search box", () => {
  it("suggests categories and products while typing", async () => {
    const { requests } = mockApi({ "GET /api/v1/search/suggest": () => json(SUGGEST) });
    const user = userEvent.setup();

    renderApp("/");
    await user.type(searchBox(), "juta");

    const options = await suggestions();
    expect(options.map((o) => o.textContent)).toEqual([
      "CategoryFootwear",
      "Goldstar G10 Sports ShoesRs. 1,720",
    ]);
    expect(searchBox()).toHaveAttribute("aria-expanded", "true");
    // Debounced: typing four letters does not send four requests.
    const suggests = requests.filter((r) => r.url.includes("/search/suggest"));
    expect(suggests.length).toBeLessThan(4);
    expect(new URL(suggests.at(-1)!.url).searchParams.get("q")).toBe("juta");
  });

  it("resizes the suggestion list with the visible viewport and releases focus on selection", async () => {
    const viewport = Object.assign(new EventTarget(), { height: 560, offsetTop: 0 });
    vi.stubGlobal("visualViewport", viewport);
    try {
      mockApi({
        "GET /api/v1/search/suggest": () => json(SUGGEST),
        "GET /api/v1/products/goldstar-g10": () => problem(404, "product_not_found"),
      });
      const user = userEvent.setup();
      renderApp("/");
      const field = searchBox();
      await user.type(field, "juta");
      const options = await suggestions();
      const list = screen.getByRole("listbox", { name: "Suggestions" });
      const initial = parseFloat(list.style.getPropertyValue("--suggestion-space"));
      viewport.height = 300;
      viewport.dispatchEvent(new Event("resize"));
      expect(parseFloat(list.style.getPropertyValue("--suggestion-space"))).toBe(initial - 260);
      await user.click(options[1]!);
      expect(await screen.findByText("This product does not exist or was removed.")).toBeVisible();
      expect(field).not.toHaveFocus();
      expect(field).toHaveAttribute("aria-expanded", "false");
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it("does not ask for suggestions before two characters", async () => {
    const { requests } = mockApi({ "GET /api/v1/search/suggest": () => json(SUGGEST) });
    const user = userEvent.setup();

    renderApp("/");
    await user.type(searchBox(), "j");
    await new Promise((resolve) => setTimeout(resolve, 300));

    expect(requests.some((r) => r.url.includes("/search/suggest"))).toBe(false);
    expect(searchBox()).toHaveAttribute("aria-expanded", "false");
  });

  it("opens a product with the keyboard", async () => {
    mockApi({
      "GET /api/v1/search/suggest": () => json(SUGGEST),
      // A 404 page is enough to prove the browser navigated to this product.
      "GET /api/v1/products/goldstar-g10": () => problem(404, "product_not_found"),
    });
    const user = userEvent.setup();

    renderApp("/");
    await user.type(searchBox(), "juta");
    await suggestions();
    await user.keyboard("{ArrowDown}{ArrowDown}");

    expect(currentOptions()[1]).toHaveAttribute("aria-selected", "true");
    expect(searchBox()).toHaveAttribute("aria-activedescendant", currentOptions()[1]!.id);

    await user.keyboard("{Enter}");
    expect(
      await screen.findByText("This product does not exist or was removed."),
    ).toBeInTheDocument();
    expect(searchBox()).toHaveAttribute("aria-expanded", "false");
  });

  it("Escape closes the list, then clears the text", async () => {
    mockApi({ "GET /api/v1/search/suggest": () => json(SUGGEST) });
    const user = userEvent.setup();

    renderApp("/");
    await user.type(searchBox(), "juta");
    await suggestions();

    await user.keyboard("{Escape}");
    expect(searchBox()).toHaveAttribute("aria-expanded", "false");
    expect(searchBox()).toHaveValue("juta");

    await user.keyboard("{Escape}");
    expect(searchBox()).toHaveValue("");
  });

  it("submitting shows the results page for that query", async () => {
    const { requests } = mockApi({
      "GET /api/v1/search/suggest": () => json(SUGGEST),
      "GET /api/v1/products": () => json({ items: [card(1)], next_cursor: null, match: "all" }),
    });
    const user = userEvent.setup();

    renderApp("/");
    await user.type(searchBox(), "जुत्ता{Enter}");

    expect(
      await screen.findByRole("heading", { level: 1, name: "Results for “जुत्ता”" }),
    ).toBeInTheDocument();
    expect(screen.getByLabelText("Sort by")).toHaveValue("relevance");
    await waitFor(() => {
      const last = new URL(requests.filter((r) => r.url.includes("/api/v1/products")).at(-1)!.url);
      expect(last.searchParams.get("q")).toBe("जुत्ता");
      expect(last.searchParams.get("sort")).toBe("relevance");
    });
    expect(searchBox()).toHaveValue("जुत्ता");
  });
});

describe("results page", () => {
  it("says when nothing matched and these are only similar", async () => {
    mockApi({
      "GET /api/v1/products": () => json({ items: [card(1)], next_cursor: null, match: "similar" }),
    });

    renderApp("/products?q=snekers");

    expect(await screen.findByText("Nothing matches “snekers”. These are similar.")).toBeVisible();
  });

  it("says when only some words matched", async () => {
    mockApi({
      "GET /api/v1/products": () => json({ items: [card(1)], next_cursor: null, match: "any" }),
    });

    renderApp("/products?q=juta%20zzzz");

    expect(
      await screen.findByText("No product matched every word, so these match some of them."),
    ).toBeInTheDocument();
  });

  it("says what a misspelled search was read as, and offers the search as it was typed", async () => {
    const { requests } = mockApi({
      "GET /api/v1/products": () =>
        json({ items: [card(1)], next_cursor: null, match: "all", corrected: "shoes" }),
    });
    const user = userEvent.setup();

    renderApp("/products?q=shose&category=mens-fashion-footwear");

    expect(
      await screen.findByRole("heading", { level: 1, name: "Showing results for “shoes”" }),
    ).toBeVisible();
    expect(screen.queryByText(/^Results for/)).toBeNull(); // not the same thing twice
    expect(searchBox()).toHaveValue("shose");

    const asTyped = screen.getByRole("link", { name: "Search instead for “shose”" });
    const sorting = screen.getByRole("combobox", { name: "Sort by" });
    const after = asTyped.compareDocumentPosition(sorting) & Node.DOCUMENT_POSITION_FOLLOWING;
    expect(after, "it belongs to the heading, so the sorting comes after it").toBeTruthy();

    await user.click(asTyped);

    await waitFor(() => {
      const last = new URL(requests.filter((r) => r.url.includes("/api/v1/products")).at(-1)!.url);
      expect(last.searchParams.get("as_typed")).toBe("true");
      expect(last.searchParams.get("q")).toBe("shose");
      expect(last.searchParams.get("category")).toBe("mens-fashion-footwear");
    });
  });

  it("keeps the search as it was typed when the filters leave nothing", async () => {
    mockApi({
      "GET /api/v1/products": () => json({ items: [], next_cursor: null, match: "all" }),
    });

    renderApp("/products?q=shose&as_typed=true&min=9000");

    expect(await screen.findByRole("link", { name: "Clear all filters" })).toHaveAttribute(
      "href",
      "/products?q=shose&as_typed=true",
    );
  });

  it("suggests trying another spelling when nothing matches", async () => {
    mockApi({
      "GET /api/v1/products": () => json({ items: [], next_cursor: null, match: "all" }),
    });

    renderApp("/products?q=xyzzy");

    expect(
      await screen.findByRole("heading", { name: "No products found for “xyzzy”" }),
    ).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "See all products" })).toHaveAttribute(
      "href",
      "/products",
    );
  });

  it("keeps the search and drops the filters when they leave nothing", async () => {
    mockApi({
      "GET /api/v1/products": () => json({ items: [], next_cursor: null, match: "all" }),
    });

    renderApp("/products?q=boots&min=9000&rating=4");

    expect(await screen.findByRole("link", { name: "Clear all filters" })).toHaveAttribute(
      "href",
      "/products?q=boots",
    );
  });

  it("offers Best match only when there is a query", async () => {
    mockApi();

    renderApp("/products");

    const sort = await screen.findByLabelText("Sort by");
    expect(sort).toHaveValue("newest");
    expect(screen.queryByRole("option", { name: "Best match" })).not.toBeInTheDocument();
  });
});
