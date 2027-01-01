import { act, fireEvent, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";

import i18n from "../i18n";
import { discountPercent, formatNpr } from "../lib/money";
import { json, mockApi, problem } from "./mockApi";
import { renderApp } from "./renderApp";

afterEach(async () => {
  await i18n.changeLanguage("en");
});

const CATEGORIES = [
  {
    id: "c1",
    slug: "mens-fashion",
    name_en: "Men's Fashion",
    name_ne: "पुरुष फेसन",
    children: [
      { id: "c2", slug: "mens-fashion-footwear", name_en: "Footwear", name_ne: null, children: [] },
    ],
  },
];

function summary(n: number, overrides: Record<string, unknown> = {}) {
  return {
    id: `p${n}`,
    slug: `shoe-${n}`,
    name_en: `Running Shoe ${n}`,
    name_ne: "जुत्ता",
    brand: "Goldstar",
    category: { slug: "mens-fashion-footwear", name_en: "Footwear", name_ne: null },
    best_price_paisa: 125000000,
    mrp_paisa: 150000000,
    offer_count: 2,
    in_stock: true,
    cod_available: true,
    image: null,
    ...overrides,
  };
}

const IMAGE = {
  url: "https://images.example.com/full.jpg",
  thumb: "https://images.example.com/thumb.jpg",
  alt: "white running shoes",
  credit_name: "Asha Photographer",
  credit_url: "https://unsplash.com/@asha",
  source: "unsplash",
};

function offer(id: string, seller: string, price: number, fee: number) {
  return {
    id,
    seller_id: `s-${id}`,
    seller_name: seller,
    seller_verified: seller !== "New Pasal",
    price_paisa: price,
    delivery_fee_paisa: fee,
    landed_price_paisa: price + fee,
    stock: 4,
    cod_available: true,
    delivery_days_min: 2,
    delivery_days_max: 3,
  };
}

it("shows the load error when a product summary arrives without variants", async () => {
  mockApi({ "GET /api/v1/products/shoe-1": () => json(summary(1)) });
  renderApp("/products/shoe-1");
  expect(await screen.findByText("Could not load products. Please try again.")).toBeVisible();
});

it("keeps the model in the Nepali product heading and browser title", async () => {
  await i18n.changeLanguage("ne");
  mockApi({ "GET /api/v1/products/shoe-1": () => json(DETAIL) });
  renderApp("/products/shoe-1");
  const name = "जुत्ता · Running Shoe 1";
  expect(await screen.findByRole("heading", { name, level: 1 })).toBeVisible();
  await waitFor(() => expect(document.title).toContain(name));
});

const DETAIL = {
  id: "p1",
  slug: "shoe-1",
  name_en: "Running Shoe 1",
  name_ne: "जुत्ता",
  brand: "Goldstar",
  description: null,
  colour: null,
  material: null,
  category: { slug: "mens-fashion-footwear", name_en: "Footwear", name_ne: null },
  parent_category: { slug: "mens-fashion", name_en: "Men's Fashion", name_ne: "पुरुष फेसन" },
  mrp_paisa: 300000,
  best_price_paisa: 250000,
  is_local_product: true,
  images: [IMAGE],
  variants: [
    {
      id: "v1",
      sku: "SKU-1",
      attributes: {},
      offers: [offer("o1", "Patan Mart", 250000, 0), offer("o2", "New Pasal", 240000, 15000)],
    },
  ],
  price_history: [
    { day: "2026-11-07", price_paisa: 280000 },
    { day: "2026-12-05", price_paisa: 260000 },
    { day: "2026-12-06", price_paisa: 250000 },
  ],
  lowest_in_30_days: true,
};

it("selects the linked seller without calling it the cheapest", async () => {
  mockApi({ "GET /api/v1/products/shoe-1": () => json(DETAIL) });
  renderApp("/products/shoe-1?offer=o2");
  expect((await screen.findByText("Selected offer from")).parentElement).toHaveTextContent(
    "New Pasal",
  );
  expect(screen.getByText("Rs. 2,400 item + Rs. 150 estimated delivery")).toBeVisible();
  expect(screen.getByText("Item price before delivery · 30 days")).toBeVisible();
  expect(screen.getByText(/Today counts only sellers with stock\./)).toBeVisible();
});

describe("money formatting", () => {
  it("formats paisa as rupees with South Asian digit grouping", () => {
    expect(formatNpr(12500000)).toBe("Rs. 1,25,000");
    expect(formatNpr(125050)).toBe("Rs. 1,250.50");
    expect(formatNpr(12500000, "ne")).toBe("रु. १,२५,०००");
  });

  it("shows both paisa digits, or none", () => {
    expect(formatNpr(31350)).toBe("Rs. 313.50");
    expect(formatNpr(31300)).toBe("Rs. 313");
    expect(formatNpr(12500050, "ne")).toBe("रु. १,२५,०००.५०");
  });

  it("computes the discount against MRP only when there is one", () => {
    expect(discountPercent(250000, 300000)).toBe(16);
    expect(discountPercent(300000, 300000)).toBeNull();
    expect(discountPercent(300000, null)).toBeNull();
    // Savings under 5% are noise, not a deal, so they are not called a discount.
    expect(discountPercent(286000, 300000)).toBeNull(); // 4.6%
    expect(discountPercent(285000, 300000)).toBe(5);
  });
});

describe("product list", () => {
  it("shows a product photographed on white on a white tile, without tinting the photo", async () => {
    const image = { ...IMAGE, alt: "white toaster", source: "abo" };
    mockApi({
      "GET /api/v1/products": () => json({ items: [summary(1, { image })], next_cursor: null }),
    });

    renderApp("/products");

    const photo = await screen.findByRole("img", { name: "white toaster" });
    expect(photo.parentElement).toHaveClass("packshot");
    expect(photo.className).not.toContain("blend");
  });

  it("resets new product pages but leaves filters and Back restoration alone", async () => {
    const scroll = vi.fn();
    vi.stubGlobal("scrollY", 900);
    vi.stubGlobal("scrollTo", scroll);
    try {
      mockApi({
        "GET /api/v1/products": () => json({ items: [summary(1)], next_cursor: null }),
        "GET /api/v1/products/shoe-1": () => json(DETAIL),
      });
      const user = userEvent.setup();
      const { router } = renderApp("/products?q=shoe");
      await user.selectOptions(screen.getByLabelText("Sort by"), "Top rated");
      expect(scroll).not.toHaveBeenCalled();
      await user.click(await screen.findByRole("link", { name: "Running Shoe 1" }));
      await screen.findByRole("heading", { name: "Running Shoe 1", level: 1 });
      expect(scroll).toHaveBeenCalledWith(0, 0);
      scroll.mockClear();
      await act(async () => {
        await router.navigate(-1);
      });
      expect(scroll).not.toHaveBeenCalled();
      await act(async () => {
        await router.navigate("/products/shoe-1#reviews");
      });
      expect(scroll).not.toHaveBeenCalled();
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it("says on a card when no seller takes cash, wherever it goes", async () => {
    mockApi({
      "GET /api/v1/categories": () => json(CATEGORIES),
      "GET /api/v1/products": () =>
        json({ items: [{ ...summary(1), cod_available: false }], next_cursor: null }),
    });
    renderApp("/products");

    const card = (await screen.findByRole("link", { name: "Running Shoe 1" })).closest("li")!;
    expect(within(card).getByText("2 sellers · No cash on delivery")).toBeVisible();
  });

  it("shows product cards with prices, discount and sellers", async () => {
    mockApi({
      "GET /api/v1/categories": () => json(CATEGORIES),
      "GET /api/v1/products": () => json({ items: [summary(1)], next_cursor: null }),
    });

    renderApp("/products");

    const card = (await screen.findByRole("link", { name: "Running Shoe 1" })).closest("li");
    expect(card).not.toBeNull();
    const scope = within(card as HTMLElement);
    expect(scope.getByText("Rs. 12,50,000")).toBeInTheDocument();
    expect(scope.getByText("with local delivery")).toBeInTheDocument();
    expect(scope.getByText("16% off")).toHaveClass("text-madder-700");
    // Whether cash is taken depends on the district too, so a card doesn't promise it.
    expect(scope.getByText("2 sellers")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Running Shoe 1" })).toHaveAttribute(
      "href",
      "/products/shoe-1",
    );
  });

  it("keeps the red label for discounts of 10% or more", async () => {
    const small = { ...summary(1), best_price_paisa: 95_000, mrp_paisa: 100_000 };
    mockApi({
      "GET /api/v1/categories": () => json(CATEGORIES),
      "GET /api/v1/products": () => json({ items: [small], next_cursor: null }),
    });

    renderApp("/products");

    expect(await screen.findByText("5% off")).not.toHaveClass("text-madder-700");
  });

  it("sends category, sort and price filters (rupees in the URL, paisa to the API)", async () => {
    const { requests } = mockApi({
      "GET /api/v1/categories": () => json(CATEGORIES),
      "GET /api/v1/products": () => json({ items: [summary(1)], next_cursor: null }),
    });
    const user = userEvent.setup();

    renderApp("/products?category=mens-fashion");
    expect(
      await screen.findByRole("heading", { level: 1, name: "Men's Fashion" }),
    ).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Footwear" })).toHaveAttribute(
      "href",
      "/products?category=mens-fashion-footwear",
    );

    await user.selectOptions(screen.getByLabelText("Sort by"), "price_asc");
    await user.type(screen.getByLabelText("Min price (Rs.)"), "1000");
    await user.type(screen.getByLabelText("Max price (Rs.)"), "5000");
    await user.click(screen.getByRole("button", { name: "Apply" }));

    await waitFor(() => {
      const last = new URL(requests.filter((r) => r.url.includes("/products")).at(-1)!.url);
      expect(Object.fromEntries(last.searchParams)).toMatchObject({
        category: "mens-fashion",
        sort: "price_asc",
        min_price: "100000",
        max_price: "500000",
      });
    });
  });

  it("doesn't filter by a lowest price above the highest one", async () => {
    const { requests } = mockApi({
      "GET /api/v1/categories": () => json(CATEGORIES),
      "GET /api/v1/products": () => json({ items: [summary(1)], next_cursor: null }),
    });
    const user = userEvent.setup();
    renderApp("/products");
    await screen.findByRole("link", { name: "Running Shoe 1" });

    const min = screen.getByLabelText("Min price (Rs.)");
    const max = screen.getByLabelText("Max price (Rs.)");
    await user.type(min, "2000");
    await user.type(max, "1000");
    await user.click(screen.getByRole("button", { name: "Apply" }));

    const said = "The lowest price is above the highest. Change one of them.";
    expect(screen.getByRole("alert")).toHaveTextContent(said);
    expect(min).toBeInvalid();
    expect(min).toHaveAccessibleDescription(said);
    await waitFor(() => expect(min).toHaveFocus());
    expect(requests.some((r) => r.url.includes("min_price"))).toBe(false);

    await user.type(max, "0"); // 10000
    expect(screen.queryByRole("alert")).toBeNull();
    await user.click(screen.getByRole("button", { name: "Apply" }));
    await waitFor(() =>
      expect(requests.some((r) => r.url.includes("max_price=1000000"))).toBe(true),
    );
  });

  it("says what is wrong with a shared link whose lowest price is above the highest", async () => {
    const { requests } = mockApi({
      "GET /api/v1/categories": () => json(CATEGORIES),
      "GET /api/v1/products": () => json({ items: [summary(1)], next_cursor: null }),
    });
    const user = userEvent.setup();
    renderApp("/products?min=5000&max=1000&rating=4");

    expect(await screen.findByRole("link", { name: "Running Shoe 1" })).toBeInTheDocument();
    const said = "The lowest price is above the highest. Change one of them.";
    expect(screen.getAllByText(said)).toHaveLength(1);
    expect(requests.some((r) => /m(in|ax)_price/.test(r.url))).toBe(false);
    expect(requests.some((r) => r.url.includes("min_rating=4"))).toBe(true);

    const min = screen.getByLabelText("Min price (Rs.)");
    expect(min).toHaveValue(5000);
    expect(min).toBeInvalid();
    expect(min).toHaveAccessibleDescription(said);

    const max = screen.getByLabelText("Max price (Rs.)");
    expect(max).toHaveValue(1000);
    await user.type(max, "0"); // 10000
    await user.click(screen.getByRole("button", { name: "Apply" }));
    await waitFor(() => expect(screen.queryByText(said)).toBeNull());
    await waitFor(() =>
      expect(
        requests.some((r) => r.url.includes("min_price=500000") && r.url.includes("=1000000")),
      ).toBe(true),
    );
  });

  it.each([
    ["min=1000&max=1000", { min_price: "100000", max_price: "100000" }],
    ["min=1000", { min_price: "100000" }],
    ["min=abc&max=1000", { max_price: "100000" }],
    ["min=-5&max=1000", { max_price: "100000" }],
    ["max=1e300", {}],
    ["min=%20&max=abc", {}],
  ])("reads the prices of the link %s", async (query, prices) => {
    const { requests } = mockApi({
      "GET /api/v1/products": () => json({ items: [summary(1)], next_cursor: null }),
    });
    renderApp(`/products?${query}`);
    await screen.findByRole("link", { name: "Running Shoe 1" });

    const list = requests.map((r) => new URL(r.url)).filter((u) => u.pathname.endsWith("products"));
    const asked = [...list.at(-1)!.searchParams].filter(([name]) => name.endsWith("_price"));
    expect(Object.fromEntries(asked)).toEqual(prices);
    expect(screen.queryByText(/The lowest price is above/)).toBeNull();
    const clear = screen.queryByRole("button", { name: "Clear" });
    expect(Boolean(clear)).toBe(Object.keys(prices).length > 0);
  });

  it("keeps the filters of a phone open while the prices are the wrong way round", async () => {
    vi.stubGlobal("matchMedia", (query: string) => ({
      matches: query.includes("width <"),
      addEventListener: () => undefined,
      removeEventListener: () => undefined,
    }));
    try {
      mockApi({ "GET /api/v1/products": () => json({ items: [summary(1)], next_cursor: null }) });
      const user = userEvent.setup();
      renderApp("/products");
      await user.click(await screen.findByRole("button", { name: "Filters" }));
      const drawer = within(await screen.findByRole("dialog"));
      await user.type(drawer.getByLabelText("Min price (Rs.)"), "2000");
      await user.type(drawer.getByLabelText("Max price (Rs.)"), "1000");
      await user.click(drawer.getByRole("button", { name: "Show results" }));

      expect(drawer.getByRole("alert")).toBeVisible();
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it.each([
    ["min=5000&max=1000", true, "Filters"],
    ["min=abc&max=", false, "Filters"],
    ["min=100&max=abc", false, "Filters (1)"],
  ])("shows on a phone what the link %s asks for", async (query, wrong, button) => {
    vi.stubGlobal("matchMedia", (media: string) => ({
      matches: media.includes("width <"),
      addEventListener: () => undefined,
      removeEventListener: () => undefined,
    }));
    try {
      mockApi({ "GET /api/v1/products": () => json({ items: [summary(1)], next_cursor: null }) });
      const user = userEvent.setup();
      renderApp(`/products?${query}`);
      const open = await screen.findByRole("button", { name: button });
      expect(screen.queryAllByText(/The lowest price is above/)).toHaveLength(wrong ? 1 : 0);
      expect(screen.queryByRole("button", { name: /abc|5000/ })).toBeNull();

      await user.click(open);
      const drawer = within(await screen.findByRole("dialog"));
      expect(drawer.queryAllByText(/The lowest price is above/)).toHaveLength(wrong ? 1 : 0);
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it("goes on with the same department when nothing fits", async () => {
    const { requests } = mockApi({
      "GET /api/v1/categories": () => json(CATEGORIES),
      "GET /api/v1/products": (request) => {
        const asked = new URL(request.url).searchParams;
        const fits = asked.get("sort") === "varied" && asked.get("category") === "mens-fashion";
        return json({ items: fits ? [summary(7)] : [], next_cursor: null });
      },
    });
    renderApp("/products?category=mens-fashion-footwear&max=1");

    expect(await screen.findByText("No products match these filters.")).toBeVisible();
    const more = await screen.findByRole("region", { name: "More in Men's Fashion" });
    expect(within(more).getByRole("link", { name: "Running Shoe 7" })).toBeVisible();
    const general = requests.filter((r) => /sort=varied/.test(r.url) && !/category=/.test(r.url));
    expect(general).toEqual([]);
  });

  it("shows the rest of the shop when the department is empty too", async () => {
    mockApi({
      "GET /api/v1/categories": () => json(CATEGORIES),
      "GET /api/v1/products": (request) => {
        const all = !new URL(request.url).searchParams.has("category");
        return json({ items: all ? [summary(8)] : [], next_cursor: null });
      },
    });
    renderApp("/products?category=mens-fashion");

    const more = await screen.findByRole("region", { name: "New arrivals" });
    expect(within(more).getByRole("link", { name: "Running Shoe 8" })).toBeVisible();
  });

  it("loads the next page with the cursor", async () => {
    mockApi({
      "GET /api/v1/products": (request) =>
        new URL(request.url).searchParams.get("cursor") === "page2"
          ? json({ items: [summary(2)], next_cursor: null })
          : json({ items: [summary(1)], next_cursor: "page2" }),
    });
    const user = userEvent.setup();

    renderApp("/products");
    await user.click(await screen.findByRole("button", { name: "Load more" }));

    expect(await screen.findByRole("link", { name: "Running Shoe 2" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Running Shoe 1" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Load more" })).not.toBeInTheDocument();
  });

  it("explains empty results, unknown categories and errors", async () => {
    mockApi();
    const { unmount } = renderApp("/products");
    expect(await screen.findByText("No products match these filters.")).toBeInTheDocument();
    unmount();

    mockApi({ "GET /api/v1/products": () => problem(404, "category_not_found") });
    renderApp("/products?category=nope");
    expect(await screen.findByText("This category does not exist.")).toBeInTheDocument();
  });

  it("offers a retry when the API fails", async () => {
    mockApi({ "GET /api/v1/products": () => problem(500, "server_error") });

    renderApp("/products");

    expect(await screen.findByRole("alert")).toHaveTextContent("Could not load products.");
    expect(screen.getByRole("button", { name: "Try again" })).toBeInTheDocument();
  });
});

describe("ratings and brands", () => {
  it("shows the average rating and count on a card", async () => {
    mockApi({
      "GET /api/v1/categories": () => json(CATEGORIES),
      "GET /api/v1/products": () =>
        json({
          items: [summary(1, { rating_average: 4.5, rating_count: 12 }), summary(2)],
          next_cursor: null,
        }),
    });

    renderApp("/products");
    // Read as text: a label on a plain paragraph is skipped by screen readers.
    expect(await screen.findByText("Rated 4.5 out of 5 from 12 reviews")).toBeInTheDocument();
    const second = screen.getByRole("link", { name: "Running Shoe 2" }).closest("li")!;
    expect(within(second).queryByLabelText(/Rated/)).not.toBeInTheDocument();
  });

  it("applies a mobile price range alongside a rating and closes the filter drawer", async () => {
    vi.stubGlobal("matchMedia", (query: string) => ({
      matches: query.includes("width <"),
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    }));
    try {
      const { requests } = mockApi({
        "GET /api/v1/categories": () => json(CATEGORIES),
        "GET /api/v1/products": () => json({ items: [summary(1)], next_cursor: null, brands: [] }),
      });
      const user = userEvent.setup();
      renderApp("/products");
      await user.click(await screen.findByRole("button", { name: /Filters/ }));
      const drawer = within(screen.getByRole("dialog"));
      const categories = drawer
        .getByText("Categories", { selector: "summary" })
        .closest("details")!;
      expect(categories.open).toBe(false);
      await user.click(within(categories).getByText("Categories"));
      expect(categories.open).toBe(true);
      expect(within(categories).getByRole("link", { name: "Men's Fashion" })).toBeVisible();
      await user.type(drawer.getAllByRole("spinbutton")[0]!, "100");
      await user.click(drawer.getByRole("checkbox", { name: "4 stars and up" }));
      await user.click(drawer.getByRole("button", { name: "Show results" }));
      expect(screen.queryByRole("dialog")).toBeNull();
      await waitFor(() =>
        expect(
          requests.some((r) => r.url.includes("min_rating=4") && r.url.includes("min_price=10000")),
        ).toBe(true),
      );
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it("filters by 4 stars and up, brands, and sorts by top rated", async () => {
    const { requests } = mockApi({
      "GET /api/v1/categories": () => json(CATEGORIES),
      "GET /api/v1/products": () =>
        json({
          items: [summary(1)],
          next_cursor: null,
          brands: [
            { brand: "Goldstar", count: 5 },
            { brand: "Caliber", count: 2 },
          ],
        }),
    });
    const user = userEvent.setup();

    renderApp("/products");
    await user.click(await screen.findByRole("checkbox", { name: "4 stars and up" }));
    await user.click(screen.getByText("Brand", { selector: "summary" }));
    await user.click(screen.getByRole("checkbox", { name: /Caliber/ }));
    await user.selectOptions(screen.getByLabelText("Sort by"), "Top rated");

    await waitFor(() => {
      const last = new URL(requests.filter((r) => r.url.includes("/api/v1/products?")).at(-1)!.url);
      expect(last.searchParams.get("min_rating")).toBe("4");
      expect(last.searchParams.getAll("brand")).toEqual(["Caliber"]);
      expect(last.searchParams.get("sort")).toBe("rating");
    });
    expect(screen.getByRole("checkbox", { name: /Caliber/ })).toBeChecked();
  });
});

describe("product page", () => {
  it("shows price, badge, credit and offers cheapest landed price first", async () => {
    mockApi({ "GET /api/v1/products/shoe-1": () => json(DETAIL) });

    renderApp("/products/shoe-1");

    expect(await screen.findByRole("heading", { level: 1 })).toHaveTextContent("Running Shoe 1");
    // The headline price; the same amount also appears in the offer list and the chart.
    expect(screen.getAllByText("Rs. 2,500")[0]).toHaveClass("text-3xl");
    expect(screen.getByText("Lowest price in 30 days")).toBeInTheDocument();
    expect(screen.getByText("Made in Nepal")).toBeInTheDocument();
    expect(screen.getByRole("img", { name: "white running shoes" })).toHaveAttribute(
      "src",
      IMAGE.url,
    );
    expect(screen.getByRole("link", { name: "Asha Photographer" })).toHaveAttribute(
      "href",
      IMAGE.credit_url,
    );

    const sellers = within(screen.getByRole("region", { name: "Compare 2 sellers" })).getAllByRole(
      "listitem",
    );
    expect(sellers[0]).toHaveTextContent("Patan Mart");
    expect(sellers[0]).toHaveTextContent("Best price");
    expect(sellers[1]).toHaveTextContent("New Pasal");
    expect(sellers[1]).toHaveTextContent("Rs. 2,400 + Rs. 150 delivery");
    expect(sellers[1]).not.toHaveTextContent("Verified");

    const chart = screen.getByRole("figure");
    expect(within(chart).getByText("30-day high").nextSibling).toHaveTextContent("Rs. 2,800");
    // No description, colour or material: the section shows only the SKU (sellers quote it).
    const about = screen.getByRole("region", { name: "About this item" });
    expect(
      within(about)
        .getAllByRole("term")
        .map((dt) => dt.textContent),
    ).toEqual(["SKU"]);
    expect(within(about).getByText("SKU").nextSibling).toHaveTextContent("SKU-1");
    expect(within(about).queryByRole("list")).not.toBeInTheDocument();
  });

  it("shows a running festival sale price on the offer (N9)", async () => {
    const onSale = {
      ...offer("o1", "Patan Mart", 250000, 0),
      sale_price_paisa: 225000,
      sale: {
        slug: "dashain-sale",
        name_en: "Dashain Sale",
        name_ne: null,
        ends_at: "2099-01-01T00:00:00Z",
        units_left: 3,
      },
    };
    mockApi({
      "GET /api/v1/products/shoe-1": () =>
        json({
          ...DETAIL,
          variants: [
            { ...DETAIL.variants[0], offers: [onSale, offer("o2", "New Pasal", 240000, 15000)] },
          ],
        }),
    });

    renderApp("/products/shoe-1");

    const link = await screen.findByRole("link", { name: "Dashain Sale" });
    expect(link).toHaveAttribute("href", "/sale/dashain-sale");
    expect(link.closest("p")).toHaveTextContent(
      "Dashain Sale price Rs. 2,250, usually Rs. 2,500. 3 left at this price.",
    );
    const sellers = within(screen.getByRole("region", { name: "Compare 2 sellers" })).getAllByRole(
      "listitem",
    );
    expect(sellers[0]).toHaveTextContent("Patan Mart");
    expect(sellers[0]).toHaveTextContent("Rs. 2,250 + free delivery");
  });

  it("shows the item's details and the dataset credit for an ABO product", async () => {
    const photo = {
      url: "/catalogue/abo/abc.webp",
      thumb: "/catalogue/abo/abc-480.webp",
      alt: "Symbol Men's Running Shoes",
      credit_name: "Amazon.com",
      credit_url: "https://amazon-berkeley-objects.s3.amazonaws.com/index.html",
      source: "abo",
    };
    mockApi({
      "GET /api/v1/products/shoe-1": () =>
        json({
          ...DETAIL,
          description: "Breathable mesh upper\nCushioned sole",
          colour: "Navy",
          material: "Mesh",
          images: [photo],
        }),
    });

    renderApp("/products/shoe-1");

    const about = await screen.findByRole("region", { name: "About this item" });
    expect(
      within(about)
        .getAllByRole("listitem")
        .map((li) => li.textContent),
    ).toEqual(["Breathable mesh upper", "Cushioned sole"]);
    expect(within(about).getByText("Colour").nextSibling).toHaveTextContent("Navy");
    expect(within(about).getByText("Material").nextSibling).toHaveTextContent("Mesh");
    expect(within(about).getByText("SKU").nextSibling).toHaveTextContent("SKU-1");
    expect(screen.getByRole("img", { name: photo.alt })).toHaveAttribute("src", photo.url);
    expect(
      within(screen.getByRole("main")).getByRole("link", { name: "Amazon Berkeley Objects" }),
    ).toHaveAttribute("href", photo.credit_url);
    expect(
      within(screen.getByRole("main")).getByRole("link", { name: "CC BY 4.0" }),
    ).toHaveAttribute("href", "https://creativecommons.org/licenses/by/4.0/");
    // The photo shows the actual item, so it is not labelled as a stand-in.
    expect(screen.queryByText(/Illustrative photo/)).not.toBeInTheDocument();
  });

  it.each([
    ["commons", true],
    ["commons-exact", false],
  ])("credits a %s photo to its author and licence", async (source, standIn) => {
    const photo = {
      ...IMAGE,
      credit_name: "A. Person, CC BY-SA 4.0",
      credit_url: "https://commons.wikimedia.org/wiki/File:A.jpg",
      source,
    };
    mockApi({
      "GET /api/v1/products/shoe-1": () => json({ ...DETAIL, images: [photo] }),
    });

    renderApp("/products/shoe-1");

    const main = await screen.findByRole("main");
    expect(await within(main).findByRole("link", { name: photo.credit_name })).toHaveAttribute(
      "href",
      photo.credit_url,
    );
    expect(within(main).getByText(/Wikimedia Commons/)).toBeInTheDocument();
    expect(within(main).queryByRole("link", { name: "Unsplash" })).not.toBeInTheDocument();
    expect(within(main).queryAllByText(/Illustrative photo/)).toHaveLength(standIn ? 1 : 0);
  });

  it("switches sizes, seller and photo without mixing prices", async () => {
    const user = userEvent.setup();
    mockApi({
      "GET /api/v1/products/shoe-1": () =>
        json({
          ...DETAIL,
          images: [IMAGE, { ...IMAGE, alt: "Side view", url: "/side.jpg" }],
          variants: [
            { ...DETAIL.variants[0], attributes: { size: "EU 41" } },
            {
              id: "v2",
              sku: "SKU-2",
              attributes: { size: "EU 42" },
              offers: [offer("o3", "Big Shoes", 310000, 0)],
            },
          ],
        }),
    });
    renderApp("/products/shoe-1");
    await user.click(await screen.findByRole("radio", { name: "42" }));
    expect(screen.getAllByText("Rs. 3,100")[0]).toHaveClass("text-3xl");
    expect(screen.queryByText("Patan Mart")).toBeNull();
    await user.click(screen.getByRole("button", { name: "Photo 2" }));
    expect(document.querySelector('article img[loading="eager"]')).toHaveAttribute(
      "src",
      "/side.jpg",
    );
  });
  it("falls back to the placeholder when a photo fails to load", async () => {
    mockApi({ "GET /api/v1/products/shoe-1": () => json(DETAIL) });

    renderApp("/products/shoe-1");

    fireEvent.error(await screen.findByRole("img", { name: "white running shoes" }));

    expect(screen.getByRole("img", { name: "No photo yet" })).toBeInTheDocument();
    expect(screen.queryByRole("img", { name: "white running shoes" })).not.toBeInTheDocument();
  });

  it("hides the badge when the price has not dropped", async () => {
    mockApi({ "GET /api/v1/products/shoe-1": () => json({ ...DETAIL, lowest_in_30_days: false }) });

    renderApp("/products/shoe-1");

    await screen.findByRole("heading", { level: 1 });
    expect(screen.queryByText("Lowest price in 30 days")).not.toBeInTheDocument();
  });

  it("shows a not-found message for a missing product", async () => {
    mockApi({ "GET /api/v1/products/gone": () => problem(404, "product_not_found") });

    renderApp("/products/gone");

    expect(
      await screen.findByText("This product does not exist or was removed."),
    ).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Back to all products" })).toHaveAttribute(
      "href",
      "/products",
    );
  });

  it("uses Nepali category names and digits in Nepali mode", async () => {
    mockApi({ "GET /api/v1/products/shoe-1": () => json(DETAIL) });
    await i18n.changeLanguage("ne");

    renderApp("/products/shoe-1");

    await screen.findByRole("heading", { level: 1 });
    expect(screen.getByRole("link", { name: "पुरुष फेसन" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "जुत्ता चप्पल" })).toBeInTheDocument();
    expect(screen.getAllByText("रु. २,५००")[0]).toHaveClass("text-3xl");
  });
});
